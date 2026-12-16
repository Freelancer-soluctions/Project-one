import express from 'express';
import {
  getAllPurchases,
  createPurchase,
  deletePurchaseById,
  deletePurchaseDetailById,
  patchPurchaseById,
  transitionPurchaseStatus,
} from './controller.js';
import {
  verifyToken,
  validateQueryParams,
  validateSchema,
  checkRoleAuthOrPermisssion,
  validatePathParam,
} from '../../middleware/index.js';
import {
  purchaseFiltersSchema,
  purchaseCreateSchema,
  purchaseStatusSchema,
  purchaseUpdateSchema,
} from './schemas/purchase.joi.js';
import { ROLESCODES, PERMISSIONCODES } from '../../utils/constants/enums.js';

const router = express.Router();
// uso global de middleware
router.use(verifyToken);

/**
 * @openapi
 * /v1/purchases:
 *   get:
 *     tags:
 *       - Purchases
 *     summary: Get all purchases with optional filters
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: providerId
 *         schema:
 *           type: integer
 *         description: Filter by provider ID
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [PENDING, RECEIVED, PAID, CANCELLED]
 *         description: Filter by lifecycle status
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Filter by start date
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Filter by end date
 *       - in: query
 *         name: minTotal
 *         schema:
 *           type: number
 *           minimum: 0
 *         description: Filter by minimum total
 *       - in: query
 *         name: maxTotal
 *         schema:
 *           type: number
 *           minimum: 0
 *         description: Filter by maximum total
 *     responses:
 *       200:
 *         description: List of purchases retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: boolean
 *                   example: false
 *                 statusCode:
 *                   type: integer
 *                   example: 200
 *                 data:
 *                   type: object
 *                   properties:
 *                     dataList:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/ResponseGetPurchase'
 *                     total:
 *                       type: integer
 *                       description: Total rows matching the filters.
 *       401:
 *         $ref: '#/components/schemas/Unauthorized'
 *       500:
 *         $ref: '#/components/schemas/Error'
 */
router.get(
  '/',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canViewPurchase],
  }),
  validateQueryParams(purchaseFiltersSchema),
  getAllPurchases
);

/**
 * @openapi
 * /v1/purchases:
 *   post:
 *     tags:
 *       - Purchases
 *     summary: Create a new purchase
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BodyPurchaseCreate'
 *     responses:
 *       201:
 *         description: Purchase created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: boolean
 *                   example: false
 *                 statusCode:
 *                   type: integer
 *                   example: 201
 *                 data:
 *                   $ref: '#/components/schemas/ResponsePurchaseCreate'
 *       401:
 *         $ref: '#/components/schemas/Unauthorized'
 *       500:
 *         $ref: '#/components/schemas/Error'
 */
router.post(
  '/',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canCreatePurchase],
  }),
  validateSchema(purchaseCreateSchema),
  createPurchase
);

/**
 * @openapi
 * /v1/purchases/{id}:
 *   patch:
 *     tags:
 *       - Purchases
 *     summary: Partially update a purchase by ID
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: Purchase ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BodyPurchasePatch'
 *     responses:
 *       200:
 *         description: Purchase updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: boolean
 *                   example: false
 *                 statusCode:
 *                   type: integer
 *                   example: 200
 *                 data:
 *                   $ref: '#/components/schemas/ResponsePurchaseUpdate'
 *       401:
 *         $ref: '#/components/schemas/Unauthorized'
 *       500:
 *         $ref: '#/components/schemas/Error'
 *     */
router.patch(
  '/:id',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canEditPurchase],
  }),
  validatePathParam,
  validateSchema(purchaseUpdateSchema),
  patchPurchaseById
);

/**
 * @openapi
 * /v1/purchases/{id}/status:
 *   patch:
 *     tags:
 *       - Purchases
 *     summary: Transition a purchase status (PAID stamps paidAt, CANCELLED reverses inventory)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: Purchase ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BodyPurchaseStatus'
 *     responses:
 *       200:
 *         description: Purchase status updated
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: boolean
 *                   example: false
 *                 statusCode:
 *                   type: integer
 *                   example: 200
 *                 data:
 *                   $ref: '#/components/schemas/ResponsePurchaseUpdate'
 *       400:
 *         description: Invalid status transition
 *       401:
 *         $ref: '#/components/schemas/Unauthorized'
 *       404:
 *         description: Purchase not found
 *       500:
 *         $ref: '#/components/schemas/Error'
 */
router.patch(
  '/:id/status',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canEditPurchase],
  }),
  validatePathParam,
  validateSchema(purchaseStatusSchema),
  transitionPurchaseStatus
);

/**
 * @openapi
 * /v1/purchases/{id}:
 *   delete:
 *     tags:
 *       - Purchases
 *     summary: Delete a purchase by ID
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: Purchase ID
 *     responses:
 *       200:
 *         $ref: '#/components/schemas/DeleteResponse'
 *       401:
 *         $ref: '#/components/schemas/Unauthorized'
 *       500:
 *         $ref: '#/components/schemas/Error'
 *     */
router.delete(
  '/:id',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canDeletePurchase],
  }),
  validatePathParam,
  deletePurchaseById
);

/**
 * @openapi
 * /v1/purchases/{id}:
 *   delete:
 *     tags:
 *       - Purchases
 *     summary: Delete a purchase by ID
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: Purchase ID
 *     responses:
 *       200:
 *         $ref: '#/components/schemas/DeleteResponse'
 *       401:
 *         $ref: '#/components/schemas/Unauthorized'
 *       500:
 *         $ref: '#/components/schemas/Error'
 */
router.delete(
  '/:id',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canDeletePurchase],
  }),
  validatePathParam,
  deletePurchaseById
);

router.delete(
  'detail/:id',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canDeletePurchase],
  }),
  validatePathParam,
  deletePurchaseDetailById
);

export default router;
