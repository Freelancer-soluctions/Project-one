import handleCatchErrorAsync from '../../utils/responses&Errors/handleCatchErrorAsync.js';
import globalResponse from '../../utils/responses&Errors/globalResponse.js';
import * as settingsService from './service.js';
import { ROLESCODES } from '../../utils/constants/enums.js';
import type {
  CreateProductCategoryInput,
  ProductCategoryFilters,
  SettingDisplayInput,
  SettingLanguageInput,
  UpdateProductCategoryInput,
  UpdateSettingInput,
} from './types.js';

/**
 * Create or update a user's language settings.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.body - Request body containing language settings
 * @param {string} req.body.language - Language code to save (e.g., 'en', 'es')
 * @param {number} [req.body.id] - Settings ID (for updates)
 * @param {string} req.userId - Authenticated user ID from token
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Sends response with created/updated language settings
 */
export const createOrUpdateSettingsLanguage = handleCatchErrorAsync(
  async (req, res) => {
    const { userId } = req;
    // Cast único del body validado por Joi (settings.joi.ts → SettingsLanguage)
    const body = req.body as SettingLanguageInput;
    const result = await settingsService.createOrUpdateSettingsLanguage(
      body,
      userId as number
    );
    globalResponse(res, 200, result);
  }
);

/**
 * Create or update a user's display settings.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.body - Request body containing display settings
 * @param {number} [req.body.id] - Settings ID (for updates)
 * @param {Object} req.body.displayOptions - Display options object
 * @param {string} req.userId - Authenticated user ID from token
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Sends response with created/updated display settings
 */
export const createOrUpdateSettingsDisplay = handleCatchErrorAsync(
  async (req, res) => {
    const { userId } = req;
    // Cast único del body validado por Joi (settings.joi.ts → SettingsDisplay)
    const body = req.body as SettingDisplayInput;
    const result = await settingsService.createOrUpdateSettingsDisplay(
      body,
      userId as number
    );
    globalResponse(res, 200, result);
  }
);

/**
 * Get user settings by ID.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.params - URL parameters
 * @param {number} req.params.id - Settings ID to retrieve
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Sends response with user settings data
 */
export const getSettingsById = handleCatchErrorAsync(async (req, res) => {
  const settingsUserId = Number(req.params['id']);

  // Ownership check (IDOR fix): the path carries the user ID whose settings
  // are requested. Only that user or an ADMIN may read them.
  const requesterId = req.userId as number | undefined;
  const isAdmin = req.userRole === ROLESCODES.ADMIN;
  if (!isAdmin && settingsUserId !== requesterId) {
    res.status(403).json({
      success: false,
      statusCode: 403,
      message: 'Forbidden: cannot view another user settings',
    });
    return;
  }

  const result = await settingsService.getSettingsById(settingsUserId);
  globalResponse(res, 200, result);
});

/**
 * Get all product categories with optional filters.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.safeQuery - Validated query parameters
 * @param {string} [req.safeQuery.description] - Description to filter categories by
 * @param {string} [req.safeQuery.code] - Code to filter categories by
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Sends a response containing the filtered categories
 */
export const getAllProductCategories = handleCatchErrorAsync(
  async (req, res) => {
    // Cast único de la query validada por Joi (SettingsProductCategoryFilters)
    const filters = req.safeQuery as ProductCategoryFilters;
    const data = await settingsService.getAllProductCategories(filters);
    globalResponse(res, 200, data);
  }
);

/**
 * Create a new product category.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.body - Request body containing category data
 * @param {string} req.body.code - Category code
 * @param {string} req.body.description - Category description
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Sends a response confirming the creation
 */
export const createProductCategory = handleCatchErrorAsync(async (req, res) => {
  // Cast único del body validado por Joi (SettingsProductCategoryCreate)
  const body = req.body as CreateProductCategoryInput;
  await settingsService.createProductCategory(body);
  globalResponse(res, 201, { message: 'Item created successfully' });
});

/**
 * Update a product category by ID.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.params - URL parameters
 * @param {number} req.params.id - Category ID to update
 * @param {Object} req.body - Request body containing updated category data
 * @param {string} req.body.description - Updated category description
 * @param {string} [req.body.code] - Updated category code
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Sends a response confirming the update
 */
export const updateProductCategoryById = handleCatchErrorAsync(
  async (req, res) => {
    const categoryId = req.params['id'];
    // Cast único del body validado por Joi (SettingsProductCategoryUpdateSchema)
    const body = req.body as UpdateProductCategoryInput;
    await settingsService.updateProductCategoryById(Number(categoryId), body);
    globalResponse(res, 200, { message: 'Item updated successfully' });
  }
);

/**
 * Delete a product category by ID.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.params - URL parameters
 * @param {number} req.params.id - Category ID to delete
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Sends a response confirming the deletion
 */
export const deleteProductCategoryById = handleCatchErrorAsync(
  async (req, res) => {
    const categoryId = req.params['id'];
    await settingsService.deleteProductCategoryById(Number(categoryId));
    globalResponse(res, 200, { message: 'Item deleted successfully' });
  }
);

/**
 * Partially update user settings by ID.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.params - URL parameters
 * @param {number} req.params.id - Settings ID to update
 * @param {Object} req.body - Request body containing partial settings data
 * @param {string} [req.body.language] - Language code to update
 * @param {Object} [req.body.displayOptions] - Display options to update
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Sends response with updated settings data
 */
export const patchSettingsById = handleCatchErrorAsync(async (req, res) => {
  const settingsId = req.params['id'];
  const { language, displayOptions, remindersEnabled } = req.body;

  // Ownership check (IDOR fix): only the owner or an ADMIN may PATCH a
  // settings row (the change adds `remindersEnabled` to this surface).
  const existing = await settingsService.getSettingsRecordById(
    Number(settingsId)
  );
  if (!existing) {
    res.status(404).json({
      success: false,
      statusCode: 404,
      message: 'Settings not found',
    });
    return;
  }
  const requesterId = req.userId as number | undefined;
  const isAdmin = req.userRole === ROLESCODES.ADMIN;
  if (!isAdmin && existing.userId !== requesterId) {
    res.status(403).json({
      success: false,
      statusCode: 403,
      message: 'Forbidden: cannot modify another user settings',
    });
    return;
  }

  // Build update object with only provided fields
  const updateData: UpdateSettingInput = {};
  if (language !== undefined) {
    updateData.language = language;
  }
  if (displayOptions !== undefined) {
    updateData.displayOptions = displayOptions;
  }
  if (remindersEnabled !== undefined) {
    updateData.remindersEnabled = remindersEnabled;
  }

  // If there's nothing to update, return early
  if (Object.keys(updateData).length === 0) {
    return globalResponse(res, 400, {
      error: true,
      message: 'No valid fields provided for update',
    });
  }

  const result = await settingsService.patchSettingsById(
    Number(settingsId),
    updateData
  );
  globalResponse(res, 200, result);
});
