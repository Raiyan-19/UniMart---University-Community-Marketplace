import express, { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import zlib from 'node:zlib';
import dotenv from 'dotenv';
import authRoutes from './server/routes/authRoutes';
import universityRoutes from './server/routes/universityRoutes';
import userRoutes from './server/routes/userRoutes';
import adminRoutes from './server/routes/adminRoutes';
import notificationRoutes from './server/routes/notificationRoutes';
import productRoutes from './server/routes/productRoutes';
import offerRoutes from './server/routes/offerRoutes';
import chatRoutes from './server/routes/chatRoutes';
import reviewRoutes from './server/routes/reviewRoutes';
import reportRoutes from './server/routes/reportRoutes';
import uploadRoutes from './server/routes/uploadRoutes';
import { prisma } from './server/db/prisma';
import { seedDatabase } from './prisma/seed';

dotenv.config();

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);
const isProduction = process.env.NODE_ENV === 'production';

// Trust reverse proxy headers (Render / Railway / Cloudflare HTTPS)
app.set('trust proxy', 1);

// Standard HTTP security headers
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Gzip compression for API JSON and text/JS/CSS responses
app.use((req: Request, res: Response, next: NextFunction) => {
  const acceptEncoding = req.headers['accept-encoding'] || '';
  if (req.method === 'HEAD' || req.headers.range || !acceptEncoding.includes('gzip')) {
    next();
    return;
  }

  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  const origWriteHead = res.writeHead.bind(res);
  let gzipStream: zlib.Gzip | null = null;
  let decided = false;

  const initCompression = () => {
    if (decided) return;
    decided = true;
    if (res.statusCode === 204 || res.statusCode === 304 || res.getHeader('Content-Encoding')) {
      return;
    }
    const contentType = String(res.getHeader('Content-Type') || '');
    if (!/^(application\/json|application\/javascript|text\/javascript|text\/|image\/svg\+xml)/i.test(contentType)) {
      return;
    }
    res.removeHeader('Content-Length');
    res.removeHeader('Accept-Ranges');
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    gzipStream = zlib.createGzip({ level: 6 });
    gzipStream.on('data', (chunk: Buffer) => {
      origWrite(chunk);
    });
    gzipStream.on('drain', () => {
      res.emit('drain');
    });
    gzipStream.on('end', () => {
      origEnd();
    });
    gzipStream.on('error', () => {
      if (!gzipStream!.destroyed) {
        gzipStream!.destroy();
      }
      if (!res.writableEnded) {
        origEnd();
      }
    });
  };

  res.on('close', () => {
    if (gzipStream && !gzipStream.destroyed) {
      gzipStream.destroy();
    }
  });

  (res as any).writeHead = (statusCode: number, reasonOrHeaders?: any, maybeHeaders?: any) => {
    const headersObj = typeof reasonOrHeaders === 'object' ? reasonOrHeaders : maybeHeaders;
    if (headersObj && typeof headersObj === 'object') {
      for (const [key, value] of Object.entries(headersObj)) {
        if (value !== undefined) {
          res.setHeader(key, value as any);
        }
      }
    }
    res.statusCode = statusCode;
    initCompression();
    return typeof reasonOrHeaders === 'string'
      ? origWriteHead(statusCode, reasonOrHeaders)
      : origWriteHead(statusCode);
  };

  (res as any).write = (chunk: any, encoding?: any, cb?: any) => {
    initCompression();
    if (gzipStream) {
      return gzipStream.write(chunk, encoding, cb);
    }
    return origWrite(chunk, encoding, cb);
  };

  (res as any).end = (chunk?: any, encoding?: any, cb?: any) => {
    let data = chunk;
    let enc = encoding;
    let callback = cb;
    if (typeof data === 'function') {
      callback = data;
      data = undefined;
      enc = undefined;
    } else if (typeof enc === 'function') {
      callback = enc;
      enc = undefined;
    }

    initCompression();
    if (gzipStream) {
      if (callback) {
        res.once('finish', callback);
      }
      if (data !== undefined) {
        gzipStream.end(data, enc);
      } else {
        gzipStream.end();
      }
      return res;
    }
    return origEnd(chunk, encoding, cb);
  };

  next();
});

// Lightweight fixed-window in-memory rate limiter for abuse-sensitive endpoints
function createRateLimiter(maxRequests: number, windowMs: number, message: string) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = `${req.ip || 'unknown'}:${req.baseUrl}${req.path}`;
    const entry = hits.get(key);
    if (!entry || now > entry.resetAt) {
      if (hits.size > 5000) {
        for (const [k, v] of hits.entries()) {
          if (now > v.resetAt) hits.delete(k);
        }
      }
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      res.status(429).json({ success: false, error: message });
      return;
    }
    next();
  };
}

const authLimiter = createRateLimiter(30, 15 * 60 * 1000, 'Too many authentication attempts. Please try again later.');
const writeLimiter = createRateLimiter(40, 15 * 60 * 1000, 'Rate limit exceeded. Please wait a few minutes.');

// Body parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static uploads and campus assets caching
const uploadsPath = path.resolve(process.cwd(), 'public', 'uploads');
app.use('/uploads', express.static(uploadsPath, { maxAge: '7d' }));
app.use('/assets/campus', express.static(path.resolve(process.cwd(), 'public', 'assets', 'campus'), { maxAge: '7d' }));

// Health check endpoint (used by Render & uptime monitors)
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'ok',
      service: 'unimart-api',
      database: 'connected',
      version: '2.0.0-postgres',
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(503).json({
      status: 'degraded',
      service: 'unimart-api',
      database: 'disconnected',
      error: err?.message || 'Database connection unavailable',
      timestamp: new Date().toISOString(),
    });
  }
});

// Rate-limit sensitive auth, upload, and report endpoints
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);
app.use('/api/auth/reset-password', authLimiter);
app.use('/api/upload', writeLimiter);
app.post('/api/reports', writeLimiter);

// Mount modular API routers
app.use('/api/auth', authRoutes);
app.use('/api/universities', universityRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/products', productRoutes);
app.use('/api/offers', offerRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/upload', uploadRoutes);

// Global API error handler
app.use('/api/*', (err: any, _req: Request, res: Response, _next: express.NextFunction) => {
  console.error('Unhandled API Error:', err);
  res.status(500).json({
    success: false,
    error: isProduction ? 'Internal server error.' : (err?.message || 'Internal server error'),
  });
});

async function startServer() {
  if (process.env.DATABASE_URL) {
    try {
      await prisma.$connect();
      await seedDatabase();
    } catch (dbErr: any) {
      console.warn('[UniMart] Database init/seed warning:', dbErr?.message || dbErr);
    }
  } else {
    console.warn('[UniMart] DATABASE_URL is not set in .env — configure PostgreSQL before calling DB endpoints.');
  }

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use('/assets', express.static(path.join(distPath, 'assets'), { maxAge: '1y', immutable: true }));
    app.use(express.static(distPath, { maxAge: '1h' }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[UniMart] Server running on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start UniMart server:', err);
  process.exit(1);
});
