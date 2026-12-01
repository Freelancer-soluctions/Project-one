import express from 'express';
import {
  getAllPayroll,
  createPayroll,
  deletePayrollById,
  updatePayrollByIdPartial,
  transitionPayrollStatus,
} from './controller.js';

import {
  payrollFiltersSchema,
  payrollCreateSchema,
  payrollUpdateSchema,
  payrollStatusSchema,
} from './schemas/payroll.joi.js';
import {
  verifyToken,
  validateQueryParams,
  validateSchema,
  checkRoleAuthOrPermisssion,
  validatePathParam,
} from '../../middleware/index.js';
import { ROLESCODES, PERMISSIONCODES } from '../../utils/constants/enums.js';

const router = express.Router();
// uso global de middleware
router.use(verifyToken);

/**
 * @swagger
 * /v1/payroll:
 *   get:
 *     summary: Get all payroll records
 *     tags: [Payroll]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: employeeId
 *         schema:
 *           type: integer
 *         description: Filter by employee ID
 *       - in: query
 *         name: month
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 12
 *         description: Filter by month
 *       - in: query
 *         name: year
 *         schema:
 *           type: integer
 *           minimum: 1900
 *           maximum: 2100
 *         description: Filter by year
 *     responses:
 *       200:
 *         description: List of payroll records
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: Payroll retrieved successfully
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:
 *                         type: integer
 *                       employeeId:
 *                         type: integer
 *                       month:
 *                         type: integer
 *                       year:
 *                         type: integer
 *                       baseSalary:
 *                         type: number
 *                       extraHours:
 *                         type: number
 *                       deductions:
 *                         type: number
 *                       totalPayment:
 *                         type: number
 *                       employee:
 *                         type: object
 *                         properties:
 *                           id:
 *                             type: integer
 *                           user:
 *                             type: object
 *                             properties:
 *                               id:
 *                                 type: integer
 *                               name:
 *                                 type: string
 *                               lastName:
 *                                 type: string
 */
router.get(
  '/',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canViewPayroll],
  }),
  validateQueryParams(payrollFiltersSchema),
  getAllPayroll
);

/**
 * @swagger
 * /v1/payroll:
 *   post:
 *     summary: Create a new payroll record
 *     tags: [Payroll]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - employeeId
 *               - month
 *               - year
 *               - baseSalary
 *               - deductions
 *             properties:
 *               employeeId:
 *                 type: integer
 *               month:
 *                 type: integer
 *                 minimum: 1
 *                 maximum: 12
 *               year:
 *                 type: integer
 *                 minimum: 1900
 *                 maximum: 2100
 *               baseSalary:
 *                 type: number
 *                 format: float
 *               extraHours:
 *                 type: number
 *                 format: float
 *               deductions:
 *                 type: number
 *                 format: float
 *               totalPayment:
 *                 type: number
 *                 format: float
 *     responses:
 *       201:
 *         description: Payroll record created successfully
 */
router.post(
  '/',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canCreatePayroll],
  }),
  validateSchema(payrollCreateSchema),
  createPayroll
);

/**
 * @swagger
 * /v1/payroll/{id}:
 *   delete:
 *     summary: Delete a payroll record
 *     tags: [Payroll]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: Payroll ID
 *     responses:
 *       200:
 *         description: Payroll record deleted successfully
 * */
router.delete(
  '/:id',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canDeletePayroll],
  }),
  validatePathParam,
  deletePayrollById
);

/**
 * @swagger
 * /v1/payroll/{id}:
 *   patch:
 *     summary: Partially update a payroll record
 *     tags: [Payroll]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: Payroll ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BodyPayrollUpdate'
 *     responses:
 *       200:
 *         description: Payroll record partially updated successfully
 * */
router.patch(
  '/:id',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canEditPayroll],
  }),
  validatePathParam,
  validateSchema(payrollUpdateSchema),
  updatePayrollByIdPartial
);

/**
 * @swagger
 * /v1/payroll/{id}/status:
 *   patch:
 *     summary: Cambia el estado de pago de la nómina (DRAFT→PAID, DRAFT→CANCELLED)
 *     tags: [Payroll]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [paymentStatus]
 *             properties:
 *               paymentStatus:
 *                 type: string
 *                 enum: [DRAFT, PAID, CANCELLED]
 *     responses:
 *       200:
 *         description: Nómina con el estado resultante (paymentDate al pasar a PAID)
 *       400:
 *         description: Transición no permitida (PAID y CANCELLED son terminales)
 *       404:
 *         description: Nómina no encontrada
 */
router.patch(
  '/:id/status',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canEditPayroll],
  }),
  validatePathParam,
  validateSchema(payrollStatusSchema),
  transitionPayrollStatus
);

export default router;
