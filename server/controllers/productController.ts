import { Request, Response } from 'express';
import crypto from 'node:crypto';
import { db } from '../db/store';
import { IProductDocument, IServiceDocument, IGuideDocument, IGraduationSaleDocument } from '../db/schema';
import { Product, ProductCondition } from '../../src/types';

async function formatProductsBatch(docs: IProductDocument[], currentUserId?: string): Promise<Product[]> {
  if (docs.length === 0) return [];
  const sellerIds = docs.map((d) => d.sellerId);
  const [users, universities, departments, wishlistIds] = await Promise.all([
    db.findUsersPublicByIds(sellerIds),
    db.getAllUniversities(),
    db.getAllDepartments(),
    currentUserId ? db.getUserWishlist(currentUserId) : Promise.resolve<string[]>([]),
  ]);

  const userMap = new Map(users.map((u) => [u._id, u]));
  const univMap = new Map(universities.map((u) => [u._id, u]));
  const deptMap = new Map(departments.map((d) => [d._id, d]));
  const wishlistSet = new Set(wishlistIds);

  return docs.map((doc) => {
    const seller = userMap.get(doc.sellerId);
    const univ = univMap.get(doc.universityId);
    const dept = deptMap.get(doc.departmentId);

    return {
      id: doc._id,
      sellerId: doc.sellerId,
      sellerName: seller?.name || 'Campus Peer',
      sellerAvatar: seller?.avatar,
      sellerRole: seller?.role,
      sellerIsVerified: seller?.isVerified,
      universityId: doc.universityId,
      universityShortName: univ?.shortName || 'BAUST',
      departmentId: doc.departmentId,
      departmentName: dept?.name,
      title: doc.title,
      description: doc.description,
      category: doc.category,
      price: doc.price,
      originalPrice: doc.originalPrice,
      condition: doc.condition,
      location: doc.location,
      images: doc.images,
      features: doc.features,
      status: doc.status,
      views: doc.views,
      saves: doc.saves,
      sellerType: doc.sellerType,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      isSaved: wishlistSet.has(doc._id),
    };
  });
}

export async function formatProduct(doc: IProductDocument, currentUserId?: string): Promise<Product> {
  const [formatted] = await formatProductsBatch([doc], currentUserId);
  return formatted;
}

export async function getProducts(req: Request, res: Response): Promise<void> {
  try {
    const {
      search,
      category,
      universityId,
      departmentId,
      condition,
      minPrice,
      maxPrice,
      sellerType,
      status,
      sort,
      limit,
      offset,
    } = req.query;

    const currentUserId = req.user?._id;

    // Public feed may only view active or sold items (never suspended or inactive)
    const allowedPublicStatuses = ['active', 'sold'];
    let statuses = ['active'];
    if (typeof status === 'string' && allowedPublicStatuses.includes(status)) {
      statuses = [status];
    } else if (status === 'all') {
      statuses = allowedPublicStatuses;
    }

    const parsedMin = minPrice ? parseFloat(minPrice as string) : undefined;
    const parsedMax = maxPrice ? parseFloat(maxPrice as string) : undefined;
    const parsedLimit = limit ? parseInt(limit as string, 10) : undefined;
    const parsedOffset = offset ? parseInt(offset as string, 10) : undefined;

    const { items, total } = await db.queryProducts({
      statuses,
      search: typeof search === 'string' ? search : undefined,
      category: typeof category === 'string' ? category : undefined,
      universityId: typeof universityId === 'string' ? universityId : undefined,
      departmentId: typeof departmentId === 'string' ? departmentId : undefined,
      condition: typeof condition === 'string' ? condition : undefined,
      sellerType: typeof sellerType === 'string' ? sellerType : undefined,
      minPrice: parsedMin !== undefined && !isNaN(parsedMin) ? parsedMin : undefined,
      maxPrice: parsedMax !== undefined && !isNaN(parsedMax) ? parsedMax : undefined,
      sort: typeof sort === 'string' ? sort : undefined,
      limit: parsedLimit !== undefined && !isNaN(parsedLimit) ? parsedLimit : undefined,
      offset: parsedOffset !== undefined && !isNaN(parsedOffset) ? parsedOffset : undefined,
    });

    const formatted = await formatProductsBatch(items, currentUserId);
    res.json({
      success: true,
      data: formatted,
      total,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch products.' });
  }
}

const CONDITION_NORMALIZE_MAP: Record<string, ProductCondition> = {
  New: 'New',
  'Brand New': 'New',
  'Like New': 'Like New',
  'Good Condition': 'Good Condition',
  Used: 'Used',
  'Fair Condition': 'Used',
};

function normalizeCondition(raw: unknown): ProductCondition | undefined {
  if (typeof raw !== 'string') return undefined;
  return CONDITION_NORMALIZE_MAP[raw.trim()];
}

export async function getProductById(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const doc = await db.findProductById(id);
    if (!doc) {
      res.status(404).json({ success: false, error: 'Product listing not found.' });
      return;
    }

    const isOwnerOrAdmin = req.user?._id === doc.sellerId || req.user?.role === 'admin';
    if ((doc.status === 'suspended' || doc.status === 'inactive') && !isOwnerOrAdmin) {
      res.status(404).json({ success: false, error: 'Product listing not found.' });
      return;
    }

    const skipView = req.query?.skipView === '1' || req.query?.skipView === 'true';
    const shouldIncrementView = !skipView && doc.status === 'active' && req.user?._id !== doc.sellerId;

    const [, similarDocs] = await Promise.all([
      shouldIncrementView ? db.incrementProductViews(id) : Promise.resolve(),
      db.findSimilarProducts(id, doc.category, doc.universityId),
    ]);
    const updatedDoc = shouldIncrementView ? { ...doc, views: (doc.views || 0) + 1 } : doc;

    const formattedAll = await formatProductsBatch([updatedDoc, ...similarDocs], req.user?._id);
    const [formatted, ...similar] = formattedAll;

    res.json({
      success: true,
      data: {
        ...formatted,
        similar,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load product.' });
  }
}

export async function createProduct(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Must be logged in to create a listing.' });
      return;
    }

    const {
      title,
      description,
      category,
      price,
      originalPrice,
      condition,
      location,
      images,
      features,
    } = req.body;

    if (
      typeof title !== 'string' ||
      !title.trim() ||
      typeof description !== 'string' ||
      !description.trim() ||
      typeof category !== 'string' ||
      !category.trim() ||
      price === undefined
    ) {
      res.status(400).json({ success: false, error: 'Title, description, category, and price are required.' });
      return;
    }

    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      res.status(400).json({ success: false, error: 'Price must be a valid non-negative number.' });
      return;
    }

    const parsedOriginalPrice =
      originalPrice !== undefined && originalPrice !== '' && originalPrice !== null
        ? Number(originalPrice)
        : undefined;
    if (parsedOriginalPrice !== undefined && (!Number.isFinite(parsedOriginalPrice) || parsedOriginalPrice < 0)) {
      res.status(400).json({ success: false, error: 'Original price must be a valid non-negative number.' });
      return;
    }

    const normalizedCondition = condition !== undefined ? normalizeCondition(condition) : 'Good Condition';
    if (!normalizedCondition) {
      res.status(400).json({ success: false, error: 'Invalid product condition.' });
      return;
    }

    const defaultImages = [
      'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?auto=format&fit=crop&w=800&q=80',
    ];

    const safeImages = Array.isArray(images)
      ? images.filter((img): img is string => typeof img === 'string' && (img.startsWith('/uploads/') || img.startsWith('https://') || img.startsWith('http://')))
      : [];

    const safeFeatures = Array.isArray(features)
      ? features.filter((f): f is string => typeof f === 'string' && f.trim().length > 0).map((f) => f.trim())
      : [];

    const newProd: IProductDocument = {
      _id: `prod-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      sellerId: req.user._id,
      universityId: req.user.universityId,
      departmentId: req.user.departmentId,
      title: title.trim(),
      description: description.trim(),
      category: category.trim(),
      price: parsedPrice,
      originalPrice: parsedOriginalPrice,
      condition: normalizedCondition,
      location: typeof location === 'string' && location.trim() ? location.trim() : `${req.user.universityId} Campus`,
      images: safeImages.length > 0 ? safeImages : defaultImages,
      features: safeFeatures,
      status: 'active',
      views: 0,
      saves: 0,
      sellerType: req.user.role === 'teacher' ? 'teacher' : 'student',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const created = await db.createProduct(newProd);

    await db.createNotification({
      _id: `notif-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      userId: req.user._id,
      type: 'listing_approved',
      title: 'Listing Published! 🚀',
      message: `Your listing "${created.title}" is now live on UniMart.`,
      isRead: false,
      link: `/product/${created._id}`,
      createdAt: new Date().toISOString(),
    });

    res.status(201).json({
      success: true,
      message: 'Product listing created successfully.',
      data: await formatProduct(created, req.user._id),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to create listing.' });
  }
}

export async function updateProduct(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const doc = await db.findProductById(id);
    if (!doc) {
      res.status(404).json({ success: false, error: 'Listing not found.' });
      return;
    }

    if (doc.sellerId !== req.user?._id && req.user?.role !== 'admin') {
      res.status(403).json({ success: false, error: 'You are not authorized to edit this listing.' });
      return;
    }

    if (doc.status === 'suspended' && req.user?.role !== 'admin') {
      res.status(403).json({ success: false, error: 'This listing is suspended by an administrator and cannot be modified.' });
      return;
    }

    const {
      title,
      description,
      category,
      price,
      originalPrice,
      condition,
      location,
      images,
      features,
      status,
    } = req.body;

    let parsedPrice: number | undefined;
    if (price !== undefined) {
      parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        res.status(400).json({ success: false, error: 'Price must be a valid non-negative number.' });
        return;
      }
    }

    let originalPriceUpdate: number | null | undefined;
    if (originalPrice === null || originalPrice === '') {
      originalPriceUpdate = null;
    } else if (originalPrice !== undefined) {
      const parsedOriginalPrice = Number(originalPrice);
      if (!Number.isFinite(parsedOriginalPrice) || parsedOriginalPrice < 0) {
        res.status(400).json({ success: false, error: 'Original price must be a valid non-negative number.' });
        return;
      }
      originalPriceUpdate = parsedOriginalPrice;
    }

    let normalizedCondition: ProductCondition | undefined;
    if (condition !== undefined) {
      normalizedCondition = normalizeCondition(condition);
      if (!normalizedCondition) {
        res.status(400).json({ success: false, error: 'Invalid product condition.' });
        return;
      }
    }

    const allowedSellerStatuses = ['active', 'sold', 'inactive'];
    let safeStatus: Product['status'] | undefined;
    if (status !== undefined) {
      if (req.user?.role === 'admin') {
        if (['active', 'sold', 'inactive', 'suspended'].includes(status)) {
          safeStatus = status;
        } else {
          res.status(400).json({ success: false, error: 'Invalid listing status transition.' });
          return;
        }
      } else if (allowedSellerStatuses.includes(status)) {
        safeStatus = status;
      } else {
        res.status(400).json({ success: false, error: 'Invalid listing status transition.' });
        return;
      }
    }

    const safeImages = Array.isArray(images)
      ? images.filter((img): img is string => typeof img === 'string' && (img.startsWith('/uploads/') || img.startsWith('https://') || img.startsWith('http://')))
      : undefined;

    const safeFeatures = Array.isArray(features)
      ? features.filter((f): f is string => typeof f === 'string' && f.trim().length > 0).map((f) => f.trim())
      : undefined;

    const updated = await db.updateProduct(id, {
      ...(typeof title === 'string' && title.trim() ? { title: title.trim() } : {}),
      ...(typeof description === 'string' && description.trim() ? { description: description.trim() } : {}),
      ...(typeof category === 'string' && category.trim() ? { category: category.trim() } : {}),
      ...(parsedPrice !== undefined ? { price: parsedPrice } : {}),
      ...(originalPriceUpdate !== undefined ? { originalPrice: originalPriceUpdate } : {}),
      ...(normalizedCondition ? { condition: normalizedCondition } : {}),
      ...(typeof location === 'string' && location.trim() ? { location: location.trim() } : {}),
      ...(safeImages && safeImages.length > 0 ? { images: safeImages } : {}),
      ...(safeFeatures !== undefined ? { features: safeFeatures } : {}),
      ...(safeStatus ? { status: safeStatus } : {}),
    });

    if (!updated) {
      res.status(404).json({ success: false, error: 'Listing not found.' });
      return;
    }

    res.json({
      success: true,
      message: 'Listing updated.',
      data: await formatProduct(updated, req.user?._id),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update listing.' });
  }
}

export async function deleteProduct(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const doc = await db.findProductById(id);
    if (!doc) {
      res.status(404).json({ success: false, error: 'Listing not found.' });
      return;
    }

    if (doc.sellerId !== req.user?._id && req.user?.role !== 'admin') {
      res.status(403).json({ success: false, error: 'Not authorized to delete this listing.' });
      return;
    }

    if (req.user?.role === 'admin') {
      await db.createAuditLog({
        _id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        adminId: req.user._id,
        adminName: req.user.name,
        action: 'LISTING_DELETED',
        targetType: 'LISTING',
        targetId: id,
        targetTitle: doc.title,
        details: `Listing permanently purged by administrator.`,
        createdAt: new Date().toISOString(),
      });
    }

    await db.deleteProduct(id);
    res.json({ success: true, message: 'Listing deleted successfully.' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to delete listing.' });
  }
}

export async function getAllAdminListings(req: Request, res: Response): Promise<void> {
  try {
    const { search, status, universityId, category } = req.query;
    let list = await db.getAllProducts();

    if (status && status !== 'all') {
      list = list.filter((p) => p.status === status);
    }

    if (search) {
      const q = (search as string).toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      );
    }

    if (universityId && universityId !== 'all') {
      list = list.filter((p) => p.universityId === universityId);
    }

    if (category && category !== 'all') {
      list = list.filter((p) => p.category.toLowerCase() === (category as string).toLowerCase());
    }

    const formatted = await formatProductsBatch(list, req.user?._id);
    res.json({
      success: true,
      data: formatted,
      total: formatted.length,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch admin listings.' });
  }
}

export async function updateListingModerationStatus(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;
    const nextStatus = status === undefined ? 'active' : status;
    if (typeof nextStatus !== 'string' || !['active', 'sold', 'inactive', 'suspended'].includes(nextStatus)) {
      res.status(400).json({ success: false, error: 'Invalid listing moderation status.' });
      return;
    }

    const doc = await db.findProductById(id);
    if (!doc) {
      res.status(404).json({ success: false, error: 'Listing not found.' });
      return;
    }

    const updated = await db.updateProduct(id, {
      status: nextStatus as Product['status'],
    });
    if (!updated) {
      res.status(404).json({ success: false, error: 'Listing not found.' });
      return;
    }

    const cleanReason = typeof reason === 'string' ? reason.trim() : '';

    await db.createAuditLog({
      _id: `audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      adminId: req.user?._id || 'admin',
      adminName: req.user?.name || 'Administrator',
      action: nextStatus === 'suspended' ? 'LISTING_SUSPENDED' : 'LISTING_STATUS_CHANGED',
      targetType: 'LISTING',
      targetId: id,
      targetTitle: doc.title,
      details: cleanReason ? `Reason: ${cleanReason}` : `Listing moderation status changed to ${nextStatus.toUpperCase()}.`,
      createdAt: new Date().toISOString(),
    });

    if (nextStatus === 'suspended') {
      await db.createNotification({
        _id: `notif-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        userId: doc.sellerId,
        type: 'system',
        title: 'Listing Moderation Notice ⚠️',
        message: `Your listing "${doc.title}" has been placed under review by campus administrators. ${cleanReason ? `Reason: ${cleanReason}` : ''}`,
        isRead: false,
        link: `/product/${doc._id}`,
        createdAt: new Date().toISOString(),
      });
    }

    res.json({
      success: true,
      message: `Listing status updated to ${nextStatus}.`,
      data: await formatProduct(updated, req.user?._id),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update listing status.' });
  }
}

// Wishlist
export async function toggleWishlist(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Please log in to save items.' });
      return;
    }

    const targetProductId = req.body?.productId || req.params.id;
    if (!targetProductId) {
      res.status(400).json({ success: false, error: 'Product ID is required.' });
      return;
    }

    const result = await db.toggleWishlist(req.user._id, targetProductId);
    res.json({
      success: true,
      isSaved: result.isSaved,
      count: result.count,
      saves: result.saves,
      data: {
        isSaved: result.isSaved,
        count: result.count,
        saves: result.saves,
      },
    });
  } catch (error: any) {
    const status = error?.message === 'Product not found' ? 404 : 500;
    res.status(status).json({ success: false, error: error?.message || 'Failed to toggle wishlist.' });
  }
}

export async function getUserWishlist(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized.' });
      return;
    }

    const savedIds = await db.getUserWishlist(req.user._id);
    const savedDocs = await db.findProductsByIds(savedIds);
    const products = await formatProductsBatch(savedDocs, req.user._id);

    res.json({ success: true, data: products, total: products.length });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to get wishlist.' });
  }
}

// Seller Dashboard Listings
export async function getMyListings(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized.' });
      return;
    }

    const userDocs = await db.findProductsBySeller(req.user._id);
    const allUserProducts = await formatProductsBatch(userDocs, req.user._id);

    const totalViews = allUserProducts.reduce((acc, curr) => acc + (curr.views || 0), 0);
    const activeCount = allUserProducts.filter((p) => p.status === 'active').length;
    const soldCount = allUserProducts.filter((p) => p.status === 'sold').length;
    const inactiveCount = allUserProducts.filter((p) => p.status === 'inactive').length;

    const statsData = {
      total: allUserProducts.length,
      active: activeCount,
      sold: soldCount,
      inactive: inactiveCount,
      totalViews,
    };

    const status = req.query.status as string | undefined;
    let filteredList = allUserProducts;
    if (status && status !== 'all') {
      filteredList = allUserProducts.filter((p) => p.status === status);
    }

    res.json({
      success: true,
      data: {
        products: filteredList,
        stats: statsData,
      },
      products: filteredList,
      stats: statsData,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch seller listings.' });
  }
}

// Services & Graduation Sales
export async function getCampusServices(req: Request, res: Response): Promise<void> {
  try {
    const { universityId, category } = req.query;
    const list = await db.getAllServices({
      universityId: typeof universityId === 'string' ? universityId : undefined,
      category: typeof category === 'string' ? category : undefined,
    });
    const providers = await db.findUsersPublicByIds(list.map((s) => s.providerId));
    const userMap = new Map(providers.map((u) => [u._id, u]));

    const formatted = list.map((s) => {
      const provider = userMap.get(s.providerId);
      return {
        id: s._id,
        providerId: s.providerId,
        providerName: provider?.name || 'Campus Expert',
        providerAvatar: provider?.avatar,
        universityId: s.universityId,
        title: s.title,
        category: s.category,
        rate: s.rate,
        location: s.location,
        rating: s.rating,
        reviewsCount: s.reviewsCount,
        description: s.description,
        status: s.status,
      };
    });
    res.json({ success: true, data: formatted });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch services.' });
  }
}

export async function createCampusService(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized. Please login to offer a service.' });
      return;
    }

    const { title, category, rate, location, description } = req.body;

    if (
      typeof title !== 'string' ||
      !title.trim() ||
      typeof category !== 'string' ||
      !category.trim() ||
      typeof rate !== 'string' ||
      !rate.trim() ||
      typeof description !== 'string' ||
      !description.trim()
    ) {
      res.status(400).json({ success: false, error: 'Title, category, rate, and description are required.' });
      return;
    }

    const allowedCategories = await db.getServiceCategories();
    const matchedCategory = allowedCategories.find(
      (c) => c.toLowerCase() === category.trim().toLowerCase()
    );
    if (!matchedCategory) {
      res.status(400).json({ success: false, error: 'Selected service category is invalid.' });
      return;
    }

    const cleanRate = rate.trim();
    const cleanLocation = typeof location === 'string' && location.trim() ? location.trim() : `${req.user.universityId || 'Campus'} (On Campus)`;

    const newService: IServiceDocument = {
      _id: `serv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      providerId: req.user._id,
      universityId: req.user.universityId || 'univ-baust',
      title: title.trim(),
      category: matchedCategory,
      rate: cleanRate.startsWith('৳') ? cleanRate : `৳ ${cleanRate}`,
      location: cleanLocation,
      rating: 5.0,
      reviewsCount: 0,
      description: description.trim(),
      status: 'active',
      createdAt: new Date().toISOString(),
    };

    await db.createService(newService);

    const formatted = {
      id: newService._id,
      providerId: newService.providerId,
      providerName: req.user.name || 'Campus Member',
      providerAvatar: req.user.avatar,
      universityId: newService.universityId,
      title: newService.title,
      category: newService.category,
      rate: newService.rate,
      location: newService.location,
      rating: newService.rating,
      reviewsCount: newService.reviewsCount,
      description: newService.description,
      status: newService.status,
    };

    res.status(201).json({
      success: true,
      message: 'Service offered successfully!',
      data: formatted,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to create campus service.' });
  }
}

export async function getServiceCategories(_req: Request, res: Response): Promise<void> {
  try {
    const categories = await db.getServiceCategories();
    res.json({ success: true, data: categories });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch service categories.' });
  }
}

export async function addServiceCategory(req: Request, res: Response): Promise<void> {
  try {
    const { name } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ success: false, error: 'Category name is required.' });
      return;
    }
    const categories = await db.addServiceCategory(name.trim());
    res.json({ success: true, message: 'Category added successfully.', data: categories });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to add service category.' });
  }
}

export async function deleteServiceCategory(req: Request, res: Response): Promise<void> {
  try {
    const { name } = req.params;
    if (!name) {
      res.status(400).json({ success: false, error: 'Category name parameter is required.' });
      return;
    }
    const categories = await db.deleteServiceCategory(decodeURIComponent(name));
    res.json({ success: true, message: 'Category removed successfully.', data: categories });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to remove service category.' });
  }
}

export async function getGraduationSales(req: Request, res: Response): Promise<void> {
  try {
    const { universityId } = req.query;
    const list = await db.getAllGraduationSales(typeof universityId === 'string' ? universityId : undefined);
    const featuredIds = list.flatMap((gs) => gs.featuredProductIds || []);
    const studentIds = list.map((gs) => gs.studentId);

    const [students, allUnivs, featuredDocs] = await Promise.all([
      db.findUsersPublicByIds(studentIds),
      db.getAllUniversities(),
      db.findProductsByIds(featuredIds),
    ]);

    const userMap = new Map(students.map((u) => [u._id, u]));
    const univMap = new Map(allUnivs.map((u) => [u._id, u]));
    const formattedAllProds = await formatProductsBatch(featuredDocs);
    const prodMap = new Map(formattedAllProds.map((p) => [p.id, p]));

    const formatted = list.map((gs) => {
      const student = userMap.get(gs.studentId);
      const univ = univMap.get(gs.universityId);
      const featured = gs.featuredProductIds
        .map((id) => prodMap.get(id))
        .filter((p): p is Product => Boolean(p));

      return {
        id: gs._id,
        studentId: gs.studentId,
        studentName: student?.name || 'Graduating Senior',
        studentAvatar: student?.avatar,
        universityId: gs.universityId,
        universityShortName: univ?.shortName || 'BAUST',
        departmentCode: gs.departmentCode,
        graduatingTerm: gs.graduatingTerm,
        quote: gs.quote,
        itemCount: gs.itemCount,
        featuredProducts: featured,
      };
    });
    res.json({ success: true, data: formatted });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch graduation sales.' });
  }
}

export async function createGraduationSale(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized. Please login to post a graduation sale.' });
      return;
    }

    const { graduatingTerm, quote, featuredProductIds } = req.body;
    if (
      typeof graduatingTerm !== 'string' ||
      !graduatingTerm.trim() ||
      typeof quote !== 'string' ||
      !quote.trim()
    ) {
      res.status(400).json({ success: false, error: 'Graduating term and farewell quote are required.' });
      return;
    }

    const sellerProducts = await db.findProductsBySeller(req.user._id);
    const activeOwnedIds = new Set(sellerProducts.filter((p) => p.status === 'active').map((p) => p._id));

    let productIds: string[] = Array.isArray(featuredProductIds)
      ? Array.from(new Set(featuredProductIds.filter((id): id is string => typeof id === 'string' && activeOwnedIds.has(id))))
      : [];
    if (productIds.length === 0) {
      productIds = sellerProducts
        .filter((p) => p.status === 'active')
        .slice(0, 6)
        .map((p) => p._id);
    }

    const [dept, univ, allSales] = await Promise.all([
      db.findDepartmentById(req.user.departmentId),
      db.findUniversityById(req.user.universityId),
      db.getAllGraduationSales(req.user.universityId),
    ]);

    const existing = allSales.find((s) => s.studentId === req.user!._id);
    const prodMap = new Map(sellerProducts.map((p) => [p._id, p]));

    if (existing) {
      const updates = {
        graduatingTerm: graduatingTerm.trim(),
        quote: quote.trim(),
        featuredProductIds: productIds,
        itemCount: productIds.length,
      };
      const updatedSale = (await db.updateGraduationSale(existing._id, updates))!;
      const featured = await formatProductsBatch(
        updatedSale.featuredProductIds.map((id) => prodMap.get(id)).filter((p): p is IProductDocument => Boolean(p))
      );

      const formatted = {
        id: updatedSale._id,
        studentId: updatedSale.studentId,
        studentName: req.user.name || 'Graduating Senior',
        studentAvatar: req.user.avatar,
        universityId: updatedSale.universityId,
        universityShortName: univ?.shortName || 'BAUST',
        departmentCode: updatedSale.departmentCode,
        graduatingTerm: updatedSale.graduatingTerm,
        quote: updatedSale.quote,
        itemCount: updatedSale.itemCount,
        featuredProducts: featured,
      };

      res.status(200).json({
        success: true,
        message: 'Existing graduation clearance bundle updated!',
        data: formatted,
      });
      return;
    }

    const newSale: IGraduationSaleDocument = {
      _id: `gs-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      studentId: req.user._id,
      universityId: req.user.universityId || 'univ-baust',
      departmentCode: dept?.code || 'CSE',
      graduatingTerm: graduatingTerm.trim(),
      quote: quote.trim(),
      itemCount: productIds.length,
      featuredProductIds: productIds,
      createdAt: new Date().toISOString(),
    };

    await db.createGraduationSale(newSale);

    const featured = await formatProductsBatch(
      newSale.featuredProductIds.map((id) => prodMap.get(id)).filter((p): p is IProductDocument => Boolean(p))
    );

    const formatted = {
      id: newSale._id,
      studentId: newSale.studentId,
      studentName: req.user.name || 'Graduating Senior',
      studentAvatar: req.user.avatar,
      universityId: newSale.universityId,
      universityShortName: univ?.shortName || 'BAUST',
      departmentCode: newSale.departmentCode,
      graduatingTerm: newSale.graduatingTerm,
      quote: newSale.quote,
      itemCount: newSale.itemCount,
      featuredProducts: featured,
    };

    res.status(201).json({
      success: true,
      message: 'Graduation clearance bundle posted successfully!',
      data: formatted,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to create graduation sale bundle.' });
  }
}

export async function updateGraduationSale(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized. Please login to update this sale.' });
      return;
    }
    const { id } = req.params;
    const sale = await db.findGraduationSaleById(id);
    if (!sale) {
      res.status(404).json({ success: false, error: 'Graduation sale not found.' });
      return;
    }

    if (sale.studentId !== req.user._id && req.user.role !== 'admin') {
      res.status(403).json({ success: false, error: 'Forbidden. You can only update your own graduation sale.' });
      return;
    }

    const { graduatingTerm, quote, featuredProductIds } = req.body;
    const updates: any = {};
    if (typeof graduatingTerm === 'string' && graduatingTerm.trim()) {
      updates.graduatingTerm = graduatingTerm.trim();
    }
    if (typeof quote === 'string' && quote.trim()) {
      updates.quote = quote.trim();
    }
    if (Array.isArray(featuredProductIds)) {
      const ownerProducts = await db.findProductsBySeller(sale.studentId);
      const ownedActiveIds = new Set(ownerProducts.filter((p) => p.status === 'active').map((p) => p._id));
      const validatedIds = Array.from(
        new Set(featuredProductIds.filter((pid): pid is string => typeof pid === 'string' && ownedActiveIds.has(pid)))
      );
      updates.featuredProductIds = validatedIds;
      updates.itemCount = validatedIds.length;
    }

    const updatedSale = await db.updateGraduationSale(id, updates);
    if (!updatedSale) {
      res.status(404).json({ success: false, error: 'Failed to update graduation sale.' });
      return;
    }

    const [student, univ, featuredDocs] = await Promise.all([
      db.findUserById(updatedSale.studentId),
      db.findUniversityById(updatedSale.universityId),
      db.findProductsByIds(updatedSale.featuredProductIds),
    ]);

    const featured = await formatProductsBatch(featuredDocs);

    const formatted = {
      id: updatedSale._id,
      studentId: updatedSale.studentId,
      studentName: student?.name || 'Graduating Senior',
      studentAvatar: student?.avatar,
      universityId: updatedSale.universityId,
      universityShortName: univ?.shortName || 'BAUST',
      departmentCode: updatedSale.departmentCode,
      graduatingTerm: updatedSale.graduatingTerm,
      quote: updatedSale.quote,
      itemCount: updatedSale.itemCount,
      featuredProducts: featured,
    };

    res.json({
      success: true,
      message: 'Graduation clearance bundle updated successfully!',
      data: formatted,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update graduation sale.' });
  }
}

export async function deleteGraduationSale(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized. Please login to delete this sale.' });
      return;
    }
    const { id } = req.params;
    const sale = await db.findGraduationSaleById(id);
    if (!sale) {
      res.status(404).json({ success: false, error: 'Graduation sale not found.' });
      return;
    }

    if (sale.studentId !== req.user._id && req.user.role !== 'admin') {
      res.status(403).json({ success: false, error: 'Forbidden. You can only delete your own graduation sale.' });
      return;
    }

    const deleted = await db.deleteGraduationSale(id);
    if (!deleted) {
      res.status(404).json({ success: false, error: 'Failed to delete graduation sale.' });
      return;
    }

    res.json({
      success: true,
      message: 'Graduation clearance bundle deleted successfully.',
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to delete graduation sale.' });
  }
}

// Guides & Campus Safety
export async function getGuides(_req: Request, res: Response): Promise<void> {
  try {
    const rawGuides = await db.getAllGuides();
    const list = rawGuides.map((g) => ({
      id: g._id,
      category: g.category,
      title: g.title,
      summary: g.summary,
      content: g.content,
      order: g.order,
      updatedAt: g.updatedAt,
    }));
    res.json({ success: true, data: list });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch campus guides.' });
  }
}

export async function createGuide(req: Request, res: Response): Promise<void> {
  try {
    const { category, title, summary, content, order } = req.body;
    if (
      typeof title !== 'string' ||
      !title.trim() ||
      typeof summary !== 'string' ||
      !summary.trim() ||
      typeof content !== 'string' ||
      !content.trim()
    ) {
      res.status(400).json({ success: false, error: 'Title, summary, and content are required.' });
      return;
    }
    const allowedCategories = ['freshers', 'trade', 'safety', 'faq'];
    const safeCategory = typeof category === 'string' && allowedCategories.includes(category) ? category : 'freshers';
    const newGuide: IGuideDocument = {
      _id: `guide-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      category: safeCategory as IGuideDocument['category'],
      title: title.trim(),
      summary: summary.trim(),
      content: content.trim(),
      order: typeof order === 'number' && Number.isFinite(order) ? order : 1,
      updatedAt: new Date().toISOString(),
    };
    const created = await db.createGuide(newGuide);
    res.status(201).json({
      success: true,
      message: 'Guide created successfully.',
      data: {
        id: created._id,
        category: created.category,
        title: created.title,
        summary: created.summary,
        content: created.content,
        order: created.order,
        updatedAt: created.updatedAt,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to create guide.' });
  }
}

export async function updateGuide(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { category, title, summary, content, order } = req.body;
    const allowedCategories = ['freshers', 'trade', 'safety', 'faq'];
    const updated = await db.updateGuide(id, {
      ...(typeof category === 'string' && allowedCategories.includes(category) ? { category: category as IGuideDocument['category'] } : {}),
      ...(typeof title === 'string' && title.trim() ? { title: title.trim() } : {}),
      ...(typeof summary === 'string' && summary.trim() ? { summary: summary.trim() } : {}),
      ...(typeof content === 'string' && content.trim() ? { content: content.trim() } : {}),
      ...(typeof order === 'number' && Number.isFinite(order) ? { order } : {}),
    });
    if (!updated) {
      res.status(404).json({ success: false, error: 'Guide not found.' });
      return;
    }
    res.json({
      success: true,
      message: 'Guide updated successfully.',
      data: {
        id: updated._id,
        category: updated.category,
        title: updated.title,
        summary: updated.summary,
        content: updated.content,
        order: updated.order,
        updatedAt: updated.updatedAt,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update guide.' });
  }
}

export async function deleteGuide(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const success = await db.deleteGuide(id);
    if (!success) {
      res.status(404).json({ success: false, error: 'Guide not found.' });
      return;
    }
    res.json({ success: true, message: 'Guide removed successfully.' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to delete guide.' });
  }
}
