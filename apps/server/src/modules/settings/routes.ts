import { Router } from 'express';
import {
  SettingsLanguage,
  SettingsDisplay,
  SettingsProductCategoryFilters,
  SettingsProductCategoryCreate,
  SettingsProductCategoryUpdateSchema,
  SettingsUpdate,
} from './schemas/settings.joi.js';
import * as settingsController from './controller.js';
import {
  verifyToken,
  validateQueryParams,
  validateSchema,
  checkRoleAuth,
  checkRoleAuthOrPermisssion,
  validatePathParam,
} from '../../middleware/index.js';
import { ROLESCODES, PERMISSIONCODES } from '../../utils/constants/enums.js';

const router = Router();
// uso global de middleware
router.use(verifyToken);

/**
 * @openapi
 * /api/v1/settings/{id}:
 *   get:
 *     tags:
 *       - Settings
 *     security:
 *       - bearerAuth: []
 *     summary: "Obtener configuración por ID"
 *     description: "Este endpoint requiere autenticación. Obtiene la configuración específica según el ID proporcionado."
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: "ID de la configuración a obtener."
 *     responses:
 *       200:
 *         description: OK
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
 *                 message:
 *                   type: string
 *                   example: "Some success message"
 *                 data:
 *                   $ref: "#/components/schemas/SettingsResponse"
 *       401:
 *         description: "Unauthorized"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Unauthorized"
 *       5XX:
 *         description: FAILED
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Error"
 */
router.get('/:id', validatePathParam, settingsController.getSettingsById);
/**
 * @openapi
 * /api/v1/settings/language:
 *   post:
 *     tags:
 *       - Settings
 *     security:
 *       - bearerAuth: []
 *     summary: "Crear o actualizar configuración de idioma"
 *     description: "Este endpoint requiere autenticación. Crea o actualiza la configuración de idioma para el usuario."
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/SettingsLanguage"
 *     responses:
 *       200:
 *         description: OK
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
 *                 message:
 *                   type: string
 *                   example: "Language settings updated successfully"
 *                 data:
 *                   $ref: "#/components/schemas/SettingsResponse"
 *       401:
 *         description: "Unauthorized"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Unauthorized"
 *       5XX:
 *         description: FAILED
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Error"
 */
router.post(
  '/language/',
  validateSchema(SettingsLanguage),
  settingsController.createOrUpdateSettingsLanguage
);
/**
 * @openapi
 * /api/v1/settings/display:
 *   post:
 *     tags:
 *       - Settings
 *     security:
 *       - bearerAuth: []
 *     summary: "Crear o actualizar configuración de visualización"
 *     description: "Este endpoint requiere autenticación. Crea o actualiza la configuración de visualización para el usuario."
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/SettingsDisplay"
 *     responses:
 *       200:
 *         description: OK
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
 *                 message:
 *                   type: string
 *                   example: "Display settings updated successfully"
 *                 data:
 *                   $ref: "#/components/schemas/SettingsResponse"
 *       401:
 *         description: "Unauthorized"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Unauthorized"
 *       5XX:
 *         description: FAILED
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Error"
 */
router.post(
  '/display/',
  validateSchema(SettingsDisplay),
  settingsController.createOrUpdateSettingsDisplay
);

/**
 * @openapi
 * /api/v1/settings/product/categories:
 *   get:
 *     tags:
 *       - Settings Product Categories
 *     security:
 *       - bearerAuth: []
 *     summary: "Obtener categorías de productos"
 *     description: "Obtiene la lista de categorías de productos.Se puede filtrar usando 'ProductCategoryFilters'."
 *     parameters:
 *       - in: query
 *         name: filters
 *         schema:
 *           $ref: "#/components/schemas/ProductCategoryFilters"
 *         required: false
 *         description: "Filtros opcionales para buscar categorías de productos."
 *     responses:
 *       200:
 *         description: OK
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
 *                 message:
 *                   type: string
 *                   example: "Some success message"
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: "#/components/schemas/ResponseGetProductCategories"
 *       401:
 *         description: "Unauthorized"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Unauthorized"
 *       5XX:
 *         description: "FAILED"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Error"
 */
router.get(
  '/product/categories',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER, ROLESCODES.USER],
    permissions: [PERMISSIONCODES.canViewCategory],
  }),
  validateQueryParams(SettingsProductCategoryFilters),
  settingsController.getAllProductCategories
);

/**
 * @openapi
 * /api/v1/settings/product/categories:
 *   post:
 *     tags:
 *       - Settings Product Categories
 *     security:
 *       - bearerAuth: []
 *     summary: "Crea una categoría de producto"
 *     description: "Este endpoint requiere autenticación. El userId se extrae automáticamente del token JWT."
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/BodyProductCategoryCreate"
 *     responses:
 *       201:
 *         description: Created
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
 *                 message:
 *                   type: string
 *                   example: "Some success message"
 *                 data:
 *                   $ref: "#/components/schemas/ResponseGetProductCategories"
 *       401:
 *         description: "Unauthorized"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Unauthorized"
 *       5XX:
 *         description: FAILED
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Error"
 */
router.post(
  '/product/categories',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canCreateCategory],
  }),
  validateSchema(SettingsProductCategoryCreate),
  settingsController.createProductCategory
);

/**
 * @openapi
 * /api/v1/settings/product/categories/{id}:
 *   patch:
 *     tags:
 *       - Settings Product Categories
 *     security:
 *       - bearerAuth: []
 *     summary: "Actualiza una categoría de producto"
 *     description: "Este endpoint requiere autenticación. El userId se extrae automáticamente del token JWT."
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: "ID del evento a actualizar."
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/BodyProductCategoryUpdate"
 *     responses:
 *       200:
 *         description: OK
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
 *                 message:
 *                   type: string
 *                   example: "Some success message"
 *                 data:
 *                   $ref: "#/components/schemas/ResponseProductCategoryCreateUpdate"
 *       401:
 *         description: "Unauthorized"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Unauthorized"
 *       5XX:
 *         description: FAILED
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Error"
 *
 */
/**
 * @openapi
 * /api/v1/settings/product/categories/{id}:
 *   delete:
 *     tags:
 *       - Settings Product Categories
 *     security:
 *       - bearerAuth: []
 *     summary: "Elimina una categoría de producto"
 *     description: "Este endpoint requiere autenticación. El userId se extrae automáticamente del token JWT."
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: "ID del evento a eliminar."
 *     responses:
 *       200:
 *         description: OK
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/DeleteResponse"
 *       401:
 *         description: "Unauthorized"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Unauthorized"
 *       5XX:
 *         description: FAILED
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Error"
 */
router.patch(
  '/product/categories/:id',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canEditCategory],
  }),
  validatePathParam,
  validateSchema(SettingsProductCategoryUpdateSchema),
  settingsController.updateProductCategoryById
);

router.delete(
  '/product/categories/:id',
  checkRoleAuthOrPermisssion({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER],
    permissions: [PERMISSIONCODES.canDeleteCategory],
  }),
  validatePathParam,
  settingsController.deleteProductCategoryById
);

/**
 * @openapi
 * /api/v1/settings/{id}:
 *   patch:
 *     tags:
 *       - Settings
 *     security:
 *       - bearerAuth: []
 *     summary: "Actualiza parcialmente la configuración del usuario"
 *     description: "Este endpoint requiere autenticación. Actualiza parcialmente la configuración del usuario por ID."
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: "ID de la configuración a actualizar."
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/SettingsPatch"
 *     responses:
 *       200:
 *         description: OK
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
 *                 message:
 *                   type: string
 *                   example: "Settings updated successfully"
 *                 data:
 *                   $ref: "#/components/schemas/SettingsResponse"
 *       400:
 *         description: Bad Request
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/BadRequest"
 *       401:
 *         description: "Unauthorized"
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Unauthorized"
 *       5XX:
 *         description: FAILED
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/Error"
 *       404:
 *         description: Not Found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/NotFound"
 * */
router.patch(
  '/:id',
  checkRoleAuth({
    allowedRoles: [ROLESCODES.ADMIN, ROLESCODES.MANAGER, ROLESCODES.USER],
  }),
  validatePathParam,
  validateSchema(SettingsUpdate),
  settingsController.patchSettingsById
);

export default router;
