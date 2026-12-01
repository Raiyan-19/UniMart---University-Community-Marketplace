import { Request, Response } from 'express';
import crypto from 'node:crypto';
import { db } from '../db/store';
import { IReviewDocument } from '../db/schema';
import { Review } from '../../src/types';

async function formatReview(doc: IReviewDocument): Promise<Review> {
  const targetId = doc.targetUserId;
  const [reviewer, target, prod] = await Promise.all([
    db.findUserById(doc.reviewerId),
    targetId ? db.findUserById(targetId) : Promise.resolve(undefined),
    doc.productId ? db.findProductById(doc.productId) : Promise.resolve(undefined),
  ]);

  return {
    id: doc._id,
    reviewerId: doc.reviewerId,
    reviewerName: reviewer?.name || 'Fellow Student',
    reviewerAvatar: reviewer?.avatar,
    reviewerRole: reviewer?.role,
    targetUserId: targetId,
    targetUserName: target?.name || 'Campus Member',
    transactionId: doc.transactionId,
    productId: doc.productId,
    productTitle: prod?.title,
    rating: doc.rating,
    comment: doc.comment,
    createdAt: doc.createdAt,
  };
}

export async function getReviews(req: Request, res: Response): Promise<void> {
  try {
    const { targetUserId } = req.query;
    let reviews = await db.getReviews();

    if (targetUserId) {
      reviews = reviews.filter((r) => r.targetUserId === targetUserId);
    }

    const formatted = await Promise.all(reviews.map(formatReview));
    res.json({
      success: true,
      data: formatted,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to retrieve reviews.' });
  }
}

export async function createReview(req: Request, res: Response): Promise<void> {
  try {
    const reviewerId = req.user?._id;
    if (!reviewerId) {
      res.status(401).json({ success: false, error: 'Unauthorized' });
      return;
    }

    const { targetUserId, transactionId, productId, rating, comment } = req.body;
    const numericRating = Number(rating);
    if (
      typeof targetUserId !== 'string' ||
      !targetUserId.trim() ||
      !Number.isFinite(numericRating) ||
      numericRating < 1 ||
      numericRating > 5 ||
      typeof comment !== 'string' ||
      !comment.trim()
    ) {
      res.status(400).json({ success: false, error: 'Target user, valid rating (1-5), and comment are required.' });
      return;
    }

    if (reviewerId === targetUserId) {
      res.status(400).json({ success: false, error: 'You cannot write a review for yourself.' });
      return;
    }

    const targetUser = await db.findUserById(targetUserId);
    if (!targetUser) {
      res.status(404).json({ success: false, error: 'Target user does not exist.' });
      return;
    }

    const hasCompletedTx = await db.hasCompletedTransactionBetween(reviewerId, targetUserId);
    if (!hasCompletedTx) {
      res.status(403).json({ success: false, error: 'You can only review peers after completing an accepted transaction with them.' });
      return;
    }

    const cleanTxId = typeof transactionId === 'string' && transactionId.trim() ? transactionId.trim() : undefined;
    const cleanProdId = typeof productId === 'string' && productId.trim() ? productId.trim() : undefined;
    const isDuplicate = await db.hasDuplicateReview(reviewerId, targetUserId, cleanTxId, cleanProdId);
    if (isDuplicate) {
      res.status(409).json({ success: false, error: 'You have already submitted a review for this transaction.' });
      return;
    }

    const newRev: IReviewDocument = {
      _id: `rev-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      reviewerId,
      targetUserId,
      transactionId: cleanTxId,
      productId: cleanProdId,
      rating: Math.round(numericRating),
      comment: comment.trim(),
      createdAt: new Date().toISOString(),
    };

    const created = await db.createReview(newRev);

    const reviewer = await db.findUserById(reviewerId);
    await db.createNotification({
      _id: `notif-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      userId: targetUserId,
      type: 'review',
      title: 'You received a new review! 🌟',
      message: `${reviewer?.name || 'A student'} left a ${newRev.rating}★ review: "${newRev.comment.slice(0, 60)}..."`,
      isRead: false,
      createdAt: new Date().toISOString(),
    });

    res.status(201).json({
      success: true,
      data: await formatReview(created),
      message: 'Review submitted successfully!',
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to create review.' });
  }
}
