import { Request, Response } from 'express';
import crypto from 'node:crypto';
import { db } from '../db/store';
import { IUniversityDocument, IDepartmentDocument } from '../db/schema';
import { University, Department } from '../../src/types';

export function formatUniversity(univ: IUniversityDocument): University {
  return {
    id: univ._id,
    name: univ.name,
    shortName: univ.shortName,
    domain: univ.domain,
    location: univ.location,
    logo: univ.logo,
    departmentIds: univ.departmentIds || [],
    createdAt: univ.createdAt,
    updatedAt: univ.updatedAt,
  };
}

export function formatDepartment(dept: IDepartmentDocument): Department {
  return {
    id: dept._id,
    name: dept.name,
    code: dept.code,
    universityId: dept.universityId,
    createdAt: dept.createdAt,
  };
}

export async function getUniversities(_req: Request, res: Response): Promise<void> {
  try {
    const list = (await db.getAllUniversities()).map(formatUniversity);
    res.json({ success: true, data: list });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch universities.' });
  }
}

export async function getUniversityById(req: Request, res: Response): Promise<void> {
  try {
    const univ = await db.findUniversityById(req.params.id);
    if (!univ) {
      res.status(404).json({ success: false, error: 'University not found.' });
      return;
    }
    const departments = (await db.getDepartmentsByUniversity(univ._id)).map(formatDepartment);
    res.json({
      success: true,
      data: {
        ...formatUniversity(univ),
        departments,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch university details.' });
  }
}

export async function createUniversity(req: Request, res: Response): Promise<void> {
  try {
    const { name, shortName, domain, location, logo } = req.body;
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      typeof shortName !== 'string' ||
      !shortName.trim() ||
      typeof domain !== 'string' ||
      !domain.trim()
    ) {
      res.status(400).json({ success: false, error: 'Name, short name, and domain are required.' });
      return;
    }

    const cleanShortName = shortName.trim().toUpperCase();
    const cleanDomain = domain.trim().toLowerCase();
    const isDuplicate = await db.findUniversityDuplicate(cleanShortName, cleanDomain);
    if (isDuplicate) {
      res.status(409).json({ success: false, error: 'A university with this short name or domain already exists.' });
      return;
    }

    const newId = `univ-${cleanShortName.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString().slice(-4)}`;
    const newUniv: IUniversityDocument = {
      _id: newId,
      name: name.trim(),
      shortName: cleanShortName,
      domain: cleanDomain,
      location: typeof location === 'string' ? location.trim() : '',
      logo: typeof logo === 'string' && logo.trim() ? logo.trim() : '🏛️',
      departmentIds: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const created = await db.createUniversity(newUniv);
    await db.createAuditLog({
      _id: `audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      adminId: req.user?._id || 'admin',
      adminName: req.user?.name || 'Administrator',
      action: 'UNIVERSITY_CREATED',
      targetType: 'UNIVERSITY',
      targetId: created._id,
      targetTitle: `${created.shortName} (${created.name})`,
      details: `Added campus domain @${created.domain}.`,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ success: true, message: 'University created successfully.', data: formatUniversity(created) });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to create university.' });
  }
}

export async function updateUniversity(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { name, shortName, domain, location, logo } = req.body;
    const existing = await db.findUniversityById(id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'University not found.' });
      return;
    }

    const nextShortName = typeof shortName === 'string' && shortName.trim() ? shortName.trim().toUpperCase() : existing.shortName;
    const nextDomain = typeof domain === 'string' && domain.trim() ? domain.trim().toLowerCase() : existing.domain;
    const isDuplicate = await db.findUniversityDuplicate(nextShortName, nextDomain, id);
    if (isDuplicate) {
      res.status(409).json({ success: false, error: 'Another university already uses this short name or domain.' });
      return;
    }

    const updated = await db.updateUniversity(id, {
      ...(typeof name === 'string' && name.trim() ? { name: name.trim() } : {}),
      ...(typeof shortName === 'string' && shortName.trim() ? { shortName: nextShortName } : {}),
      ...(typeof domain === 'string' && domain.trim() ? { domain: nextDomain } : {}),
      ...(typeof location === 'string' ? { location: location.trim() } : {}),
      ...(typeof logo === 'string' && logo.trim() ? { logo: logo.trim() } : {}),
    });

    if (!updated) {
      res.status(404).json({ success: false, error: 'University not found.' });
      return;
    }

    await db.createAuditLog({
      _id: `audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      adminId: req.user?._id || 'admin',
      adminName: req.user?.name || 'Administrator',
      action: 'UNIVERSITY_UPDATED',
      targetType: 'UNIVERSITY',
      targetId: updated._id,
      targetTitle: `${updated.shortName} (${updated.name})`,
      details: `Updated campus settings (@${updated.domain}).`,
      createdAt: new Date().toISOString(),
    });

    res.json({ success: true, message: 'University updated successfully.', data: formatUniversity(updated) });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update university.' });
  }
}

export async function deleteUniversity(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const univ = await db.findUniversityById(id);
    if (!univ) {
      res.status(404).json({ success: false, error: 'University not found.' });
      return;
    }

    const deleted = await db.deleteUniversity(id);
    if (!deleted) {
      res.status(409).json({
        success: false,
        error: 'Cannot delete this university while users or listings still belong to it.',
      });
      return;
    }

    await db.createAuditLog({
      _id: `audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      adminId: req.user?._id || 'admin',
      adminName: req.user?.name || 'Administrator',
      action: 'UNIVERSITY_DELETED',
      targetType: 'UNIVERSITY',
      targetId: id,
      targetTitle: `${univ.shortName} (${univ.name})`,
      details: 'Removed campus registry and its departments.',
      createdAt: new Date().toISOString(),
    });
    res.json({ success: true, message: 'University and related departments removed.' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to delete university.' });
  }
}

// Department Endpoints
export async function getDepartments(req: Request, res: Response): Promise<void> {
  try {
    const universityId = req.query.universityId as string;
    const list = universityId
      ? await db.getDepartmentsByUniversity(universityId)
      : await db.getAllDepartments();
    res.json({ success: true, data: list.map(formatDepartment) });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch departments.' });
  }
}

export async function createDepartment(req: Request, res: Response): Promise<void> {
  try {
    const { name, code, universityId } = req.body;
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      typeof code !== 'string' ||
      !code.trim() ||
      typeof universityId !== 'string' ||
      !universityId.trim()
    ) {
      res.status(400).json({ success: false, error: 'Department name, code, and university ID are required.' });
      return;
    }

    const univ = await db.findUniversityById(universityId);
    if (!univ) {
      res.status(404).json({ success: false, error: 'Target university does not exist.' });
      return;
    }

    const newDeptId = `dept-${univ.shortName.toLowerCase()}-${code.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString().slice(-3)}`;
    const newDept: IDepartmentDocument = {
      _id: newDeptId,
      name: name.trim(),
      code: code.trim().toUpperCase(),
      universityId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const created = await db.createDepartment(newDept);
    await db.createAuditLog({
      _id: `audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      adminId: req.user?._id || 'admin',
      adminName: req.user?.name || 'Administrator',
      action: 'DEPARTMENT_CREATED',
      targetType: 'DEPARTMENT',
      targetId: created._id,
      targetTitle: `${created.code} — ${created.name}`,
      details: `Added department under ${univ.shortName}.`,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ success: true, message: 'Department created.', data: formatDepartment(created) });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to create department.' });
  }
}

export async function updateDepartment(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { name, code } = req.body;
    const updated = await db.updateDepartment(id, {
      ...(typeof name === 'string' && name.trim() ? { name: name.trim() } : {}),
      ...(typeof code === 'string' && code.trim() ? { code: code.trim().toUpperCase() } : {}),
    });

    if (!updated) {
      res.status(404).json({ success: false, error: 'Department not found.' });
      return;
    }

    await db.createAuditLog({
      _id: `audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      adminId: req.user?._id || 'admin',
      adminName: req.user?.name || 'Administrator',
      action: 'DEPARTMENT_UPDATED',
      targetType: 'DEPARTMENT',
      targetId: updated._id,
      targetTitle: `${updated.code} — ${updated.name}`,
      details: 'Updated department metadata.',
      createdAt: new Date().toISOString(),
    });

    res.json({ success: true, message: 'Department updated.', data: formatDepartment(updated) });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update department.' });
  }
}

export async function deleteDepartment(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const dept = await db.findDepartmentById(id);
    if (!dept) {
      res.status(404).json({ success: false, error: 'Department not found.' });
      return;
    }
    const deleted = await db.deleteDepartment(id);
    if (!deleted) {
      res.status(409).json({
        success: false,
        error: 'Cannot delete this department while users or listings still belong to it.',
      });
      return;
    }

    await db.createAuditLog({
      _id: `audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      adminId: req.user?._id || 'admin',
      adminName: req.user?.name || 'Administrator',
      action: 'DEPARTMENT_DELETED',
      targetType: 'DEPARTMENT',
      targetId: id,
      targetTitle: `${dept.code} — ${dept.name}`,
      details: 'Removed academic department.',
      createdAt: new Date().toISOString(),
    });
    res.json({ success: true, message: 'Department removed successfully.' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to delete department.' });
  }
}
