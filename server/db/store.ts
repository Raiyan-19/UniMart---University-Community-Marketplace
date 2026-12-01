import crypto from 'node:crypto';
import { prisma } from './prisma';
import {
  IUserDocument,
  IUniversityDocument,
  IDepartmentDocument,
  INotificationDocument,
  IProductDocument,
  IOfferDocument,
  ITransactionDocument,
  IReviewDocument,
  IMessageDocument,
  IConversationDocument,
  IReportDocument,
  IServiceDocument,
  IGraduationSaleDocument,
  IGuideDocument,
  IAuditLogDocument,
} from './schema';

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const generatedSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, generatedSalt, 64).toString('hex');
  return { hash, salt: generatedSalt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  if (!password || !hash || !salt) return false;
  try {
    const result = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(hash, 'hex');
    if (stored.length === 0 || stored.length !== result.length) {
      return false;
    }
    return crypto.timingSafeEqual(stored, result);
  } catch {
    return false;
  }
}

export function hashSecretToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateResetCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

// Mappers from Prisma rows -> existing Document interfaces
function toUserDoc(u: any): IUserDocument {
  return {
    _id: u.id,
    name: u.name,
    email: u.email,
    passwordHash: u.passwordHash,
    salt: u.salt,
    role: u.role as IUserDocument['role'],
    universityId: u.universityId,
    departmentId: u.departmentId,
    phone: u.phone,
    avatar: u.avatar,
    bio: u.bio,
    studentId: u.studentId ?? undefined,
    designation: u.designation ?? undefined,
    currentSemester: u.currentSemester ?? undefined,
    resetPasswordToken: u.resetPasswordToken ?? undefined,
    resetPasswordExpires: u.resetPasswordExpires ? u.resetPasswordExpires.toISOString() : undefined,
    isVerified: u.isVerified,
    status: u.status as IUserDocument['status'],
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
}

function toUniversityDoc(u: any): IUniversityDocument {
  return {
    _id: u.id,
    name: u.name,
    shortName: u.shortName,
    domain: u.domain,
    location: u.location,
    logo: u.logo,
    departmentIds: Array.isArray(u.departments) ? u.departments.map((d: any) => d.id) : [],
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
}

function toDepartmentDoc(d: any): IDepartmentDocument {
  return {
    _id: d.id,
    name: d.name,
    code: d.code,
    universityId: d.universityId,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
}

function toProductDoc(p: any): IProductDocument {
  return {
    _id: p.id,
    sellerId: p.sellerId,
    universityId: p.universityId,
    departmentId: p.departmentId,
    title: p.title,
    description: p.description,
    category: p.category,
    price: p.price,
    originalPrice: p.originalPrice ?? undefined,
    condition: p.condition as IProductDocument['condition'],
    location: p.location,
    images: p.images || [],
    features: p.features || [],
    status: p.status as IProductDocument['status'],
    views: p.views,
    saves: p.saves,
    sellerType: p.sellerType as IProductDocument['sellerType'],
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

function toOfferDoc(o: any): IOfferDocument {
  return {
    _id: o.id,
    productId: o.productId,
    buyerId: o.buyerId,
    sellerId: o.sellerId,
    amount: o.amount,
    notes: o.notes ?? undefined,
    status: o.status as IOfferDocument['status'],
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
  };
}

function toTransactionDoc(t: any): ITransactionDocument {
  return {
    _id: t.id,
    offerId: t.offerId,
    productId: t.productId,
    buyerId: t.buyerId,
    sellerId: t.sellerId,
    agreedPrice: t.agreedPrice,
    status: t.status as ITransactionDocument['status'],
    completedAt: t.completedAt.toISOString(),
  };
}

function toReviewDoc(r: any): IReviewDocument {
  return {
    _id: r.id,
    transactionId: r.transactionId ?? undefined,
    productId: r.productId ?? undefined,
    reviewerId: r.reviewerId,
    targetUserId: r.targetUserId,
    rating: r.rating,
    comment: r.comment,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function toConversationDoc(c: any): IConversationDocument {
  const unread = (c.unreadCount as Record<string, number>) || {};
  return {
    _id: c.id,
    productId: c.productId,
    participantIds: c.participantIds || [],
    lastMessage: c.lastMessage ?? undefined,
    lastMessageAt: c.lastMessageAt ? c.lastMessageAt.toISOString() : undefined,
    unreadCount: unread,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

function toMessageDoc(m: any): IMessageDocument {
  return {
    _id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    receiverId: m.receiverId,
    content: m.content,
    isOffer: m.isOffer,
    offerAmount: m.offerAmount ?? undefined,
    image: m.image ?? undefined,
    isRead: m.isRead,
    createdAt: m.createdAt.toISOString(),
  };
}

function toReportDoc(r: any): IReportDocument {
  return {
    _id: r.id,
    reporterId: r.reporterId,
    targetType: r.targetType as IReportDocument['targetType'],
    targetId: r.targetId,
    reason: r.reason,
    details: r.details ?? undefined,
    status: r.status as IReportDocument['status'],
    resolutionNotes: r.resolutionNotes ?? undefined,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function toServiceDoc(s: any): IServiceDocument {
  return {
    _id: s.id,
    providerId: s.providerId,
    universityId: s.universityId,
    title: s.title,
    category: s.category,
    rate: s.rate,
    location: s.location,
    rating: s.rating,
    reviewsCount: s.reviewsCount,
    description: s.description,
    status: s.status as IServiceDocument['status'],
    createdAt: s.createdAt.toISOString(),
  };
}

function toGraduationSaleDoc(g: any): IGraduationSaleDocument {
  return {
    _id: g.id,
    studentId: g.studentId,
    universityId: g.universityId,
    departmentCode: g.departmentCode,
    graduatingTerm: g.graduatingTerm,
    quote: g.quote,
    itemCount: g.itemCount,
    featuredProductIds: g.featuredProductIds || [],
    createdAt: g.createdAt.toISOString(),
  };
}

function toGuideDoc(g: any): IGuideDocument {
  return {
    _id: g.id,
    category: g.category as IGuideDocument['category'],
    title: g.title,
    summary: g.summary,
    content: g.content,
    order: g.order,
    updatedAt: g.updatedAt.toISOString(),
  };
}

function toNotificationDoc(n: any): INotificationDocument {
  return {
    _id: n.id,
    userId: n.userId,
    type: n.type as INotificationDocument['type'],
    title: n.title,
    message: n.message,
    isRead: n.isRead,
    link: n.link ?? undefined,
    avatar: n.avatar ?? undefined,
    createdAt: n.createdAt.toISOString(),
  };
}

function toAuditLogDoc(l: any): IAuditLogDocument {
  return {
    _id: l.id,
    adminId: l.adminId,
    adminName: l.adminName,
    action: l.action,
    targetType: l.targetType,
    targetId: l.targetId ?? undefined,
    targetTitle: l.targetTitle ?? undefined,
    details: l.details ?? undefined,
    createdAt: l.createdAt.toISOString(),
  };
}

class DatabaseStore {
  private metaCache: {
    universities?: { data: IUniversityDocument[]; expiresAt: number };
    departments?: { data: IDepartmentDocument[]; expiresAt: number };
    serviceCategories?: { data: string[]; expiresAt: number };
    guides?: { data: IGuideDocument[]; expiresAt: number };
  } = {};

  private readonly META_TTL_MS = 60_000;

  // Users
  public async findUserById(id: string): Promise<IUserDocument | undefined> {
    const u = await prisma.user.findUnique({ where: { id } });
    return u ? toUserDoc(u) : undefined;
  }

  public async findUsersPublicByIds(
    ids: string[]
  ): Promise<Array<{ _id: string; name: string; avatar: string; role: IUserDocument['role']; isVerified: boolean }>> {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return [];
    const list = await prisma.user.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, name: true, avatar: true, role: true, isVerified: true },
    });
    return list.map((u) => ({
      _id: u.id,
      name: u.name,
      avatar: u.avatar,
      role: u.role as IUserDocument['role'],
      isVerified: u.isVerified,
    }));
  }

  public async findUserByEmail(email: string): Promise<IUserDocument | undefined> {
    const clean = email.trim().toLowerCase();
    const u = await prisma.user.findUnique({ where: { email: clean } });
    return u ? toUserDoc(u) : undefined;
  }

  public async findUserByResetToken(tokenHash: string, email?: string): Promise<IUserDocument | undefined> {
    const where: any = { resetPasswordToken: tokenHash };
    if (email && email.trim()) {
      where.email = email.trim().toLowerCase();
    }
    const u = await prisma.user.findFirst({ where });
    return u ? toUserDoc(u) : undefined;
  }

  public async getAllUsers(): Promise<IUserDocument[]> {
    const list = await prisma.user.findMany({ orderBy: { createdAt: 'desc' } });
    return list.map(toUserDoc);
  }

  public async getAdminDashboardStats(): Promise<{
    totalUsers: number;
    totalStudents: number;
    totalTeachers: number;
    totalAdmins: number;
    totalUniversities: number;
    totalDepartments: number;
    pendingVerifications: number;
    activeListings: number;
    completedDeals: number;
    totalOffers: number;
    pendingReports: number;
  }> {
    const [
      totalUsers,
      totalStudents,
      totalTeachers,
      totalAdmins,
      totalUniversities,
      totalDepartments,
      pendingVerifications,
      activeListings,
      completedDeals,
      totalOffers,
      pendingReports,
    ] = await prisma.$transaction([
      prisma.user.count(),
      prisma.user.count({ where: { role: 'student' } }),
      prisma.user.count({ where: { role: 'teacher' } }),
      prisma.user.count({ where: { role: 'admin' } }),
      prisma.university.count(),
      prisma.department.count(),
      prisma.user.count({ where: { isVerified: false } }),
      prisma.product.count({ where: { status: 'active' } }),
      prisma.transaction.count(),
      prisma.offer.count(),
      prisma.report.count({ where: { status: 'PENDING' } }),
    ]);
    return {
      totalUsers,
      totalStudents,
      totalTeachers,
      totalAdmins,
      totalUniversities,
      totalDepartments,
      pendingVerifications,
      activeListings,
      completedDeals,
      totalOffers,
      pendingReports,
    };
  }

  public async createUser(user: IUserDocument): Promise<IUserDocument> {
    const created = await prisma.user.create({
      data: {
        id: user._id,
        name: user.name,
        email: user.email.trim().toLowerCase(),
        passwordHash: user.passwordHash,
        salt: user.salt,
        role: user.role,
        universityId: user.universityId,
        departmentId: user.departmentId,
        phone: user.phone,
        avatar: user.avatar,
        bio: user.bio,
        studentId: user.studentId,
        designation: user.designation,
        currentSemester: user.currentSemester,
        resetPasswordToken: user.resetPasswordToken,
        resetPasswordExpires: user.resetPasswordExpires ? new Date(user.resetPasswordExpires) : null,
        isVerified: user.isVerified,
        status: user.status,
      },
    });
    return toUserDoc(created);
  }

  public async updateUser(id: string, updates: Partial<IUserDocument>): Promise<IUserDocument | undefined> {
    try {
      const data: any = { ...updates };
      delete data._id;
      delete data.createdAt;
      delete data.updatedAt;
      if ('resetPasswordToken' in updates && updates.resetPasswordToken === undefined) {
        data.resetPasswordToken = null;
      }
      if ('resetPasswordExpires' in updates) {
        data.resetPasswordExpires = updates.resetPasswordExpires
          ? new Date(updates.resetPasswordExpires)
          : null;
      }

      const updated = await prisma.user.update({ where: { id }, data });
      return toUserDoc(updated);
    } catch (err: any) {
      if (err?.code === 'P2025') return undefined;
      throw err;
    }
  }

  // Universities & Departments (with short TTL cache)
  public async getAllUniversities(): Promise<IUniversityDocument[]> {
    const cached = this.metaCache.universities;
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const list = await prisma.university.findMany({
      include: { departments: { select: { id: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const mapped = list.map(toUniversityDoc);
    this.metaCache.universities = { data: mapped, expiresAt: Date.now() + this.META_TTL_MS };
    return mapped;
  }

  public async findUniversityById(id: string): Promise<IUniversityDocument | undefined> {
    const u = await prisma.university.findUnique({
      where: { id },
      include: { departments: { select: { id: true } } },
    });
    return u ? toUniversityDoc(u) : undefined;
  }

  public async createUniversity(univ: IUniversityDocument): Promise<IUniversityDocument> {
    const created = await prisma.university.create({
      data: {
        id: univ._id,
        name: univ.name,
        shortName: univ.shortName,
        domain: univ.domain,
        location: univ.location,
        logo: univ.logo,
      },
      include: { departments: { select: { id: true } } },
    });
    delete this.metaCache.universities;
    return toUniversityDoc(created);
  }

  public async updateUniversity(id: string, updates: Partial<IUniversityDocument>): Promise<IUniversityDocument | undefined> {
    try {
      const data: any = { ...updates };
      delete data._id;
      delete data.departmentIds;
      delete data.createdAt;
      delete data.updatedAt;
      const updated = await prisma.university.update({
        where: { id },
        data,
        include: { departments: { select: { id: true } } },
      });
      delete this.metaCache.universities;
      return toUniversityDoc(updated);
    } catch (err: any) {
      if (err?.code === 'P2025') return undefined;
      throw err;
    }
  }

  public async deleteUniversity(id: string): Promise<boolean> {
    try {
      await prisma.university.delete({ where: { id } });
      delete this.metaCache.universities;
      delete this.metaCache.departments;
      return true;
    } catch (err: any) {
      if (err?.code === 'P2025' || err?.code === 'P2003') return false;
      throw err;
    }
  }

  public async findUniversityDuplicate(shortName: string, domain: string, excludeId?: string): Promise<boolean> {
    const existing = await prisma.university.findFirst({
      where: {
        ...(excludeId ? { id: { not: excludeId } } : {}),
        OR: [
          { shortName: { equals: shortName.trim(), mode: 'insensitive' } },
          { domain: { equals: domain.trim(), mode: 'insensitive' } },
        ],
      },
      select: { id: true },
    });
    return Boolean(existing);
  }

  public async getAllDepartments(): Promise<IDepartmentDocument[]> {
    const cached = this.metaCache.departments;
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const list = await prisma.department.findMany({ orderBy: { code: 'asc' } });
    const mapped = list.map(toDepartmentDoc);
    this.metaCache.departments = { data: mapped, expiresAt: Date.now() + this.META_TTL_MS };
    return mapped;
  }

  public async getDepartmentsByUniversity(universityId: string): Promise<IDepartmentDocument[]> {
    const all = await this.getAllDepartments();
    return all.filter((d) => d.universityId === universityId);
  }

  public async findDepartmentById(id: string): Promise<IDepartmentDocument | undefined> {
    const d = await prisma.department.findUnique({ where: { id } });
    return d ? toDepartmentDoc(d) : undefined;
  }

  public async createDepartment(dept: IDepartmentDocument): Promise<IDepartmentDocument> {
    const created = await prisma.department.create({
      data: {
        id: dept._id,
        name: dept.name,
        code: dept.code,
        universityId: dept.universityId,
      },
    });
    delete this.metaCache.departments;
    delete this.metaCache.universities;
    return toDepartmentDoc(created);
  }

  public async updateDepartment(id: string, updates: Partial<IDepartmentDocument>): Promise<IDepartmentDocument | undefined> {
    try {
      const data: any = { ...updates };
      delete data._id;
      delete data.createdAt;
      delete data.updatedAt;
      const updated = await prisma.department.update({ where: { id }, data });
      delete this.metaCache.departments;
      return toDepartmentDoc(updated);
    } catch (err: any) {
      if (err?.code === 'P2025') return undefined;
      throw err;
    }
  }

  public async deleteDepartment(id: string): Promise<boolean> {
    try {
      await prisma.department.delete({ where: { id } });
      delete this.metaCache.departments;
      delete this.metaCache.universities;
      return true;
    } catch (err: any) {
      if (err?.code === 'P2025' || err?.code === 'P2003') return false;
      throw err;
    }
  }

  // Products
  public async getAllProducts(): Promise<IProductDocument[]> {
    const list = await prisma.product.findMany({ orderBy: { createdAt: 'desc' } });
    return list.map(toProductDoc);
  }

  public async queryProducts(filters: {
    statuses?: string[];
    search?: string;
    category?: string;
    universityId?: string;
    departmentId?: string;
    condition?: string;
    sellerType?: string;
    minPrice?: number;
    maxPrice?: number;
    sort?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ items: IProductDocument[]; total: number }> {
    const where: any = {};
    if (filters.statuses && filters.statuses.length > 0) {
      where.status = filters.statuses.length === 1 ? filters.statuses[0] : { in: filters.statuses };
    }
    if (filters.universityId && filters.universityId !== 'all') {
      where.universityId = filters.universityId;
    }
    if (filters.departmentId && filters.departmentId !== 'all') {
      where.departmentId = filters.departmentId;
    }
    if (filters.condition && filters.condition !== 'all') {
      const condMap: Record<string, string[]> = {
        New: ['New', 'Brand New'],
        'Brand New': ['New', 'Brand New'],
        Used: ['Used', 'Fair Condition'],
        'Fair Condition': ['Used', 'Fair Condition'],
      };
      const matched = condMap[filters.condition];
      where.condition = matched ? { in: matched } : filters.condition;
    }
    if (filters.sellerType && filters.sellerType !== 'all') {
      where.sellerType = filters.sellerType;
    }
    if (filters.category && filters.category !== 'all' && filters.category !== 'All') {
      where.category = { equals: filters.category, mode: 'insensitive' };
    }
    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
      where.price = {};
      if (filters.minPrice !== undefined) where.price.gte = filters.minPrice;
      if (filters.maxPrice !== undefined) where.price.lte = filters.maxPrice;
    }
    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { category: { contains: q, mode: 'insensitive' } },
      ];
    }

    let orderBy: any = { createdAt: 'desc' };
    if (filters.sort === 'price_asc') orderBy = { price: 'asc' };
    else if (filters.sort === 'price_desc') orderBy = { price: 'desc' };
    else if (filters.sort === 'popular') orderBy = { views: 'desc' };

    const take = filters.limit && filters.limit > 0 ? Math.min(filters.limit, 200) : undefined;
    const skip = filters.offset !== undefined && filters.offset >= 0 ? filters.offset : undefined;

    if (take !== undefined) {
      const [rows, total] = await Promise.all([
        prisma.product.findMany({ where, orderBy, take, ...(skip !== undefined ? { skip } : {}) }),
        prisma.product.count({ where }),
      ]);
      return { items: rows.map(toProductDoc), total };
    }

    const rows = await prisma.product.findMany({ where, orderBy });
    return { items: rows.map(toProductDoc), total: rows.length };
  }

  public async findProductsByIds(ids: string[]): Promise<IProductDocument[]> {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return [];
    const list = await prisma.product.findMany({
      where: { id: { in: uniqueIds } },
      orderBy: { createdAt: 'desc' },
    });
    return list.map(toProductDoc);
  }

  public async findProductsBySeller(sellerId: string): Promise<IProductDocument[]> {
    const list = await prisma.product.findMany({
      where: { sellerId },
      orderBy: { createdAt: 'desc' },
    });
    return list.map(toProductDoc);
  }

  public async findSimilarProducts(excludeId: string, category: string, universityId: string): Promise<IProductDocument[]> {
    const list = await prisma.product.findMany({
      where: {
        id: { not: excludeId },
        status: 'active',
        OR: [{ category }, { universityId }],
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    return list.map(toProductDoc);
  }

  public async getDashboardSummaryCounts(userId: string): Promise<{ myListings: number; savedItems: number; messages: number }> {
    const [myListings, savedItems, convs] = await Promise.all([
      prisma.product.count({ where: { sellerId: userId } }),
      prisma.wishlist.count({ where: { userId } }),
      prisma.conversation.findMany({
        where: { participantIds: { has: userId } },
        select: { id: true, productId: true, participantIds: true },
      }),
    ]);

    const seen = new Set<string>();
    let messages = 0;
    for (const c of convs) {
      const otherId = c.participantIds.find((id) => id !== userId) || '';
      const key = `${c.productId}_${otherId}`;
      if (!seen.has(key)) {
        seen.add(key);
        messages += 1;
      }
    }

    return { myListings, savedItems, messages };
  }

  public async findProductById(id: string): Promise<IProductDocument | undefined> {
    const p = await prisma.product.findUnique({ where: { id } });
    return p ? toProductDoc(p) : undefined;
  }

  public async incrementProductViews(id: string): Promise<void> {
    await prisma.product.update({
      where: { id },
      data: { views: { increment: 1 } },
    });
  }

  public async createProduct(product: IProductDocument): Promise<IProductDocument> {
    const created = await prisma.product.create({
      data: {
        id: product._id,
        sellerId: product.sellerId,
        universityId: product.universityId,
        departmentId: product.departmentId,
        title: product.title,
        description: product.description,
        category: product.category,
        price: product.price,
        originalPrice: product.originalPrice ?? null,
        condition: product.condition,
        location: product.location,
        images: product.images || [],
        features: product.features || [],
        status: product.status,
        views: product.views || 0,
        saves: product.saves || 0,
        sellerType: product.sellerType,
      },
    });
    return toProductDoc(created);
  }

  public async updateProduct(
    id: string,
    updates: Omit<Partial<IProductDocument>, 'originalPrice'> & { originalPrice?: number | null }
  ): Promise<IProductDocument | undefined> {
    try {
      const data: any = { ...updates };
      delete data._id;
      delete data.createdAt;
      delete data.updatedAt;
      const updated = await prisma.product.update({ where: { id }, data });
      return toProductDoc(updated);
    } catch (err: any) {
      if (err?.code === 'P2025') return undefined;
      throw err;
    }
  }

  public async deleteProduct(id: string): Promise<boolean> {
    try {
      await prisma.product.delete({ where: { id } });
      return true;
    } catch (err: any) {
      if (err?.code === 'P2025') return false;
      throw err;
    }
  }

  // Wishlist
  public async getUserWishlist(userId: string): Promise<string[]> {
    const rows = await prisma.wishlist.findMany({
      where: { userId },
      select: { productId: true },
    });
    return rows.map((r) => r.productId);
  }

  public async toggleWishlist(userId: string, productId: string): Promise<{ isSaved: boolean; count: number; saves: number }> {
    if (!productId) {
      throw new Error('Product ID is required');
    }
    return prisma.$transaction(async (tx) => {
      const existing = await tx.wishlist.findUnique({
        where: { userId_productId: { userId, productId } },
      });
      const prod = await tx.product.findUnique({ where: { id: productId } });
      if (!prod) {
        throw new Error('Product not found');
      }

      let isSaved = false;
      let updatedSaves = prod.saves;
      if (existing) {
        await tx.wishlist.delete({ where: { id: existing.id } });
        const updated = await tx.product.update({
          where: { id: productId },
          data: { saves: Math.max(0, prod.saves - 1) },
        });
        updatedSaves = updated.saves;
        isSaved = false;
      } else {
        await tx.wishlist.create({ data: { userId, productId } });
        const updated = await tx.product.update({
          where: { id: productId },
          data: { saves: { increment: 1 } },
        });
        updatedSaves = updated.saves;
        if (prod.sellerId !== userId) {
          await tx.notification.create({
            data: {
              id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              userId: prod.sellerId,
              type: 'wishlist',
              title: 'Someone saved your listing!',
              message: `Your item "${prod.title}" has been saved by another student.`,
              isRead: false,
              link: `/product/${prod.id}`,
            },
          });
        }
        isSaved = true;
      }

      const count = await tx.wishlist.count({ where: { userId } });
      return { isSaved, count, saves: updatedSaves };
    }, { maxWait: 10000, timeout: 15000 });
  }

  // Offers & Transactions
  public async getAllOffers(): Promise<IOfferDocument[]> {
    const list = await prisma.offer.findMany({ orderBy: { createdAt: 'desc' } });
    return list.map(toOfferDoc);
  }

  public async findOfferById(id: string): Promise<IOfferDocument | undefined> {
    const o = await prisma.offer.findUnique({ where: { id } });
    return o ? toOfferDoc(o) : undefined;
  }

  public async createOffer(offer: IOfferDocument): Promise<IOfferDocument> {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.offer.create({
        data: {
          id: offer._id,
          productId: offer.productId,
          buyerId: offer.buyerId,
          sellerId: offer.sellerId,
          amount: offer.amount,
          notes: offer.notes ?? null,
          status: offer.status,
        },
      });
      const prod = await tx.product.findUnique({ where: { id: offer.productId } });
      const buyer = await tx.user.findUnique({ where: { id: offer.buyerId } });

      await tx.notification.create({
        data: {
          id: `notif-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
          userId: offer.sellerId,
          type: 'offer',
          title: `New Offer Received: ৳ ${offer.amount.toLocaleString()}`,
          message: `${buyer?.name || 'A buyer'} made an offer of ৳ ${offer.amount.toLocaleString()} for "${prod?.title || 'your item'}".`,
          isRead: false,
          link: `/product/${offer.productId}`,
        },
      });
      return row;
    }, { maxWait: 10000, timeout: 15000 });
    return toOfferDoc(created);
  }

  public async updateOfferStatus(offerId: string, status: IOfferDocument['status']): Promise<IOfferDocument | undefined> {
    const updated = await prisma.$transaction(async (tx) => {
      // Atomic conditional update prevents concurrent accept/reject/cancel races
      const claimed = await tx.offer.updateMany({
        where: { id: offerId, status: 'PENDING' },
        data: { status },
      });
      if (claimed.count === 0) return null;

      const row = await tx.offer.findUnique({ where: { id: offerId } });
      if (!row) return null;

      const prod = await tx.product.findUnique({ where: { id: row.productId } });
      if (status === 'ACCEPTED' && prod?.status === 'sold') {
        throw new Error('PRODUCT_ALREADY_SOLD');
      }

      if (status === 'ACCEPTED') {
        if (prod) {
          await tx.product.update({ where: { id: prod.id }, data: { status: 'sold' } });
        }
        // Expire any other competing pending offers on this sold product
        const competing = await tx.offer.findMany({
          where: { productId: row.productId, id: { not: row.id }, status: 'PENDING' },
          select: { id: true, buyerId: true },
        });
        if (competing.length > 0) {
          await tx.offer.updateMany({
            where: { id: { in: competing.map((c) => c.id) }, status: 'PENDING' },
            data: { status: 'EXPIRED' },
          });
          await Promise.all(
            competing.map((c) =>
              tx.notification.create({
                data: {
                  id: `notif-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
                  userId: c.buyerId,
                  type: 'offer',
                  title: 'Offer Expired',
                  message: `"${prod?.title || 'The item'}" was sold to another buyer.`,
                  isRead: false,
                },
              })
            )
          );
        }

        await tx.transaction.upsert({
          where: { offerId: row.id },
          update: { agreedPrice: row.amount, status: 'COMPLETED' },
          create: {
            id: `trans-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
            offerId: row.id,
            productId: row.productId,
            buyerId: row.buyerId,
            sellerId: row.sellerId,
            agreedPrice: row.amount,
            status: 'COMPLETED',
          },
        });
        await tx.notification.create({
          data: {
            id: `notif-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
            userId: row.buyerId,
            type: 'offer',
            title: 'Offer Accepted! 🎉',
            message: `Your offer of ৳ ${row.amount.toLocaleString()} for "${prod?.title || 'the item'}" has been accepted! You can now complete the transaction.`,
            isRead: false,
          },
        });
      } else if (status === 'REJECTED') {
        await tx.notification.create({
          data: {
            id: `notif-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
            userId: row.buyerId,
            type: 'offer',
            title: 'Offer Declined',
            message: `Your offer for "${prod?.title || 'the item'}" was declined by the seller.`,
            isRead: false,
          },
        });
      }

      return row;
    }, { maxWait: 10000, timeout: 15000 });

    return updated ? toOfferDoc(updated) : undefined;
  }

  public async getTransactions(): Promise<ITransactionDocument[]> {
    const list = await prisma.transaction.findMany({ orderBy: { completedAt: 'desc' } });
    return list.map(toTransactionDoc);
  }

  public async hasCompletedTransactionBetween(userA: string, userB: string): Promise<boolean> {
    const count = await prisma.transaction.count({
      where: {
        status: 'COMPLETED',
        OR: [
          { buyerId: userA, sellerId: userB },
          { buyerId: userB, sellerId: userA },
        ],
      },
    });
    return count > 0;
  }

  // Reviews
  public async getReviews(): Promise<IReviewDocument[]> {
    const list = await prisma.review.findMany({ orderBy: { createdAt: 'desc' } });
    return list.map(toReviewDoc);
  }

  public async hasDuplicateReview(reviewerId: string, targetUserId: string, transactionId?: string, productId?: string): Promise<boolean> {
    if (transactionId) {
      const count = await prisma.review.count({ where: { reviewerId, transactionId } });
      if (count > 0) return true;
    }
    const count = await prisma.review.count({
      where: {
        reviewerId,
        targetUserId,
        ...(productId ? { productId } : {}),
      },
    });
    return count > 0;
  }

  public async createReview(review: IReviewDocument): Promise<IReviewDocument> {
    const created = await prisma.review.create({
      data: {
        id: review._id,
        transactionId: review.transactionId ?? null,
        productId: review.productId ?? null,
        reviewerId: review.reviewerId,
        targetUserId: review.targetUserId,
        rating: review.rating,
        comment: review.comment,
      },
    });
    return toReviewDoc(created);
  }

  // Chat Conversations & Messages
  public async getConversationsForUser(userId: string): Promise<IConversationDocument[]> {
    const valid = await prisma.conversation.findMany({
      where: { participantIds: { has: userId } },
      orderBy: { updatedAt: 'desc' },
    });
    const seen = new Set<string>();
    return valid
      .filter((c) => {
        const otherId = c.participantIds.find((id) => id !== userId) || '';
        const key = `${c.productId}_${otherId}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map(toConversationDoc);
  }

  public async findConversation(productId: string, buyerId: string, sellerId: string): Promise<IConversationDocument | undefined> {
    const list = await prisma.conversation.findMany({
      where: {
        productId,
        participantIds: { hasEvery: [buyerId, sellerId] },
      },
    });
    return list[0] ? toConversationDoc(list[0]) : undefined;
  }

  public async createConversation(conv: IConversationDocument): Promise<IConversationDocument> {
    const created = await prisma.conversation.create({
      data: {
        id: conv._id,
        productId: conv.productId,
        participantIds: conv.participantIds,
        lastMessage: conv.lastMessage ?? null,
        lastMessageAt: conv.lastMessageAt ? new Date(conv.lastMessageAt) : new Date(),
        unreadCount: (conv.unreadCount || {}) as any,
      },
    });
    return toConversationDoc(created);
  }

  public async getMessages(conversationId: string): Promise<IMessageDocument[]> {
    const list = await prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
    });
    return list.map(toMessageDoc);
  }

  public async createMessage(msg: IMessageDocument, options?: { skipNotification?: boolean }): Promise<IMessageDocument> {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.message.create({
        data: {
          id: msg._id,
          conversationId: msg.conversationId,
          senderId: msg.senderId,
          receiverId: msg.receiverId,
          content: msg.content || '',
          isOffer: !!msg.isOffer,
          offerAmount: msg.offerAmount ?? null,
          image: msg.image ?? null,
          isRead: !!msg.isRead,
        },
      });

      const conv = await tx.conversation.findUnique({ where: { id: msg.conversationId } });
      if (conv) {
        const unread = { ...((conv.unreadCount as Record<string, number>) || {}) };
        unread[msg.receiverId] = (unread[msg.receiverId] || 0) + 1;
        await tx.conversation.update({
          where: { id: conv.id },
          data: {
            lastMessage: msg.content || '',
            lastMessageAt: row.createdAt,
            unreadCount: unread,
          },
        });
      }

      if (!options?.skipNotification) {
        const sender = await tx.user.findUnique({ where: { id: msg.senderId } });
        await tx.notification.create({
          data: {
            id: `notif-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
            userId: msg.receiverId,
            type: 'message',
            title: `New message from ${sender?.name || 'Peer'}`,
            message: msg.content || 'You received a new campus message',
            isRead: false,
          },
        });
      }

      return row;
    }, { maxWait: 10000, timeout: 15000 });
    return toMessageDoc(created);
  }

  public async getConversationById(id: string): Promise<IConversationDocument | undefined> {
    const c = await prisma.conversation.findUnique({ where: { id } });
    return c ? toConversationDoc(c) : undefined;
  }

  public async markConversationRead(conversationId: string, userId: string): Promise<void> {
    const conv = await prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!conv) return;
    const unread = { ...((conv.unreadCount as Record<string, number>) || {}) };
    unread[userId] = 0;
    await prisma.$transaction([
      prisma.conversation.update({
        where: { id: conversationId },
        data: { unreadCount: unread },
      }),
      prisma.message.updateMany({
        where: { conversationId, receiverId: userId, isRead: false },
        data: { isRead: true },
      }),
    ]);
  }

  // Reports
  public async getAllReports(): Promise<IReportDocument[]> {
    const list = await prisma.report.findMany({ orderBy: { createdAt: 'desc' } });
    return list.map(toReportDoc);
  }

  public async createReport(report: IReportDocument): Promise<IReportDocument> {
    const created = await prisma.report.create({
      data: {
        id: report._id,
        reporterId: report.reporterId,
        targetType: report.targetType,
        targetId: report.targetId,
        reason: report.reason,
        details: report.details ?? '',
        status: report.status,
      },
    });
    return toReportDoc(created);
  }

  public async updateReportStatus(
    reportId: string,
    status: IReportDocument['status'],
    adminNotes?: string
  ): Promise<IReportDocument | undefined> {
    try {
      const updated = await prisma.report.update({
        where: { id: reportId },
        data: {
          status,
          ...(adminNotes !== undefined ? { resolutionNotes: adminNotes } : {}),
        },
      });
      return toReportDoc(updated);
    } catch (err: any) {
      if (err?.code === 'P2025') return undefined;
      throw err;
    }
  }

  // Services
  public async getAllServices(filters?: { universityId?: string; category?: string }): Promise<IServiceDocument[]> {
    const where: any = {};
    if (filters?.universityId && filters.universityId !== 'all') {
      where.universityId = filters.universityId;
    }
    if (filters?.category && filters.category !== 'all' && filters.category !== 'All') {
      where.category = { equals: filters.category, mode: 'insensitive' };
    }
    const list = await prisma.campusService.findMany({ where, orderBy: { createdAt: 'desc' } });
    return list.map(toServiceDoc);
  }

  public async findServiceById(id: string): Promise<IServiceDocument | undefined> {
    const s = await prisma.campusService.findUnique({ where: { id } });
    return s ? toServiceDoc(s) : undefined;
  }

  public async getServiceCategories(): Promise<string[]> {
    const cached = this.metaCache.serviceCategories;
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const list = await prisma.serviceCategory.findMany({ orderBy: { createdAt: 'asc' } });
    const data = list.length === 0
      ? ['PC & Software', 'Academic Help', 'Design & Creative', 'Tutoring']
      : list.map((c) => c.name);
    this.metaCache.serviceCategories = { data, expiresAt: Date.now() + this.META_TTL_MS };
    return data;
  }

  public async addServiceCategory(category: string): Promise<string[]> {
    const clean = category.trim();
    if (clean) {
      const existing = await prisma.serviceCategory.findFirst({
        where: { name: { equals: clean, mode: 'insensitive' } },
      });
      if (!existing) {
        await prisma.serviceCategory.create({ data: { name: clean } });
      }
    }
    delete this.metaCache.serviceCategories;
    return this.getServiceCategories();
  }

  public async deleteServiceCategory(category: string): Promise<string[]> {
    const clean = category.trim();
    await prisma.serviceCategory.deleteMany({
      where: { name: { equals: clean, mode: 'insensitive' } },
    });
    delete this.metaCache.serviceCategories;
    return this.getServiceCategories();
  }

  public async createService(service: IServiceDocument): Promise<IServiceDocument> {
    const created = await prisma.campusService.create({
      data: {
        id: service._id,
        providerId: service.providerId,
        universityId: service.universityId,
        title: service.title,
        category: service.category,
        rate: service.rate,
        location: service.location,
        rating: service.rating,
        reviewsCount: service.reviewsCount,
        description: service.description,
        status: service.status,
      },
    });
    return toServiceDoc(created);
  }

  // Graduation Sales
  public async getAllGraduationSales(universityId?: string): Promise<IGraduationSaleDocument[]> {
    const where: any = {};
    if (universityId && universityId !== 'all') {
      where.universityId = universityId;
    }
    const list = await prisma.graduationSale.findMany({ where, orderBy: { createdAt: 'desc' } });
    return list.map(toGraduationSaleDoc);
  }

  public async findGraduationSaleById(id: string): Promise<IGraduationSaleDocument | undefined> {
    const gs = await prisma.graduationSale.findUnique({ where: { id } });
    return gs ? toGraduationSaleDoc(gs) : undefined;
  }

  public async createGraduationSale(sale: IGraduationSaleDocument): Promise<IGraduationSaleDocument> {
    const created = await prisma.graduationSale.create({
      data: {
        id: sale._id,
        studentId: sale.studentId,
        universityId: sale.universityId,
        departmentCode: sale.departmentCode,
        graduatingTerm: sale.graduatingTerm,
        quote: sale.quote,
        itemCount: sale.itemCount,
        featuredProductIds: sale.featuredProductIds || [],
      },
    });
    return toGraduationSaleDoc(created);
  }

  public async updateGraduationSale(
    id: string,
    updates: Partial<IGraduationSaleDocument>
  ): Promise<IGraduationSaleDocument | null> {
    try {
      const data: any = { ...updates };
      delete data._id;
      delete data.createdAt;
      const updated = await prisma.graduationSale.update({ where: { id }, data });
      return toGraduationSaleDoc(updated);
    } catch (err: any) {
      if (err?.code === 'P2025') return null;
      throw err;
    }
  }

  public async deleteGraduationSale(id: string): Promise<boolean> {
    try {
      await prisma.graduationSale.delete({ where: { id } });
      return true;
    } catch (err: any) {
      if (err?.code === 'P2025') return false;
      throw err;
    }
  }

  // Guides Management (with short TTL cache)
  public async getAllGuides(): Promise<IGuideDocument[]> {
    const cached = this.metaCache.guides;
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const list = await prisma.guide.findMany({ orderBy: { order: 'asc' } });
    const mapped = list.map(toGuideDoc);
    this.metaCache.guides = { data: mapped, expiresAt: Date.now() + this.META_TTL_MS };
    return mapped;
  }

  public async createGuide(guide: IGuideDocument): Promise<IGuideDocument> {
    const created = await prisma.guide.create({
      data: {
        id: guide._id,
        category: guide.category,
        title: guide.title,
        summary: guide.summary,
        content: guide.content,
        order: guide.order || 0,
      },
    });
    delete this.metaCache.guides;
    return toGuideDoc(created);
  }

  public async updateGuide(id: string, updates: Partial<IGuideDocument>): Promise<IGuideDocument | undefined> {
    try {
      const data: any = { ...updates };
      delete data._id;
      delete data.updatedAt;
      const updated = await prisma.guide.update({ where: { id }, data });
      delete this.metaCache.guides;
      return toGuideDoc(updated);
    } catch (err: any) {
      if (err?.code === 'P2025') return undefined;
      throw err;
    }
  }

  public async deleteGuide(id: string): Promise<boolean> {
    try {
      await prisma.guide.delete({ where: { id } });
      delete this.metaCache.guides;
      return true;
    } catch (err: any) {
      if (err?.code === 'P2025') return false;
      throw err;
    }
  }

  // Notifications
  public async getNotificationsByUser(userId: string): Promise<INotificationDocument[]> {
    const list = await prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return list.map(toNotificationDoc);
  }

  public async createNotification(notif: INotificationDocument): Promise<INotificationDocument> {
    const created = await prisma.notification.create({
      data: {
        id: notif._id,
        userId: notif.userId,
        type: notif.type,
        title: notif.title,
        message: notif.message,
        isRead: notif.isRead,
        link: notif.link ?? null,
        avatar: notif.avatar ?? null,
      },
    });
    return toNotificationDoc(created);
  }

  public async markNotificationAsRead(id: string, userId: string): Promise<boolean> {
    const res = await prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
    return res.count > 0;
  }

  public async markAllNotificationsAsRead(userId: string): Promise<number> {
    const res = await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return res.count;
  }

  // Audit Logs
  public async getAuditLogs(): Promise<IAuditLogDocument[]> {
    const list = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 250,
    });
    return list.map(toAuditLogDoc);
  }

  public async createAuditLog(log: IAuditLogDocument): Promise<IAuditLogDocument> {
    const created = await prisma.auditLog.create({
      data: {
        id: log._id,
        adminId: log.adminId,
        adminName: log.adminName,
        action: log.action,
        targetType: log.targetType,
        targetId: log.targetId ?? null,
        targetTitle: log.targetTitle ?? null,
        details: log.details ?? null,
      },
    });
    return toAuditLogDoc(created);
  }
}

export const db = new DatabaseStore();
