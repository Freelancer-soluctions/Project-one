/** --------------------------------------
 * Sección Global
 * -------------------------------------- */
/**
 * @openapi
 * components:
 *   schemas:
 *     Error:
 *       type: object
 *       properties:
 *        error:
 *          type: boolean
 *          example: true
 *        statusCode:
 *          type: number
 *          example: 500
 *        message:
 *          type: string
 *          example: "Some error message"
 *
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     BadRequest:
 *       type: object
 *       properties:
 *         error:
 *           type: boolean
 *           example: true
 *         statusCode:
 *           type: integer
 *           example: 400
 *         message:
 *           type: string
 *           example: "Validation failed"
 *     NotFound:
 *       type: object
 *       properties:
 *         error:
 *           type: boolean
 *           example: true
 *         statusCode:
 *           type: integer
 *           example: 404
 *         message:
 *           type: string
 *           example: "Resource not found"
 *
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     Unauthorized:
 *       type: object
 *       properties:
 *        message:
 *          type: string
 *          example: "Unauthorized"
 *
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     Forbidden:
 *       type: object
 *       properties:
 *         error:
 *           type: boolean
 *           example: true
 *         statusCode:
 *           type: integer
 *           example: 403
 *         message:
 *           type: string
 *           example: "Forbidden"
 *
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     Conflict:
 *       type: object
 *       properties:
 *         error:
 *           type: boolean
 *           example: true
 *         statusCode:
 *           type: integer
 *           example: 409
 *         message:
 *           type: string
 *           example: "Conflict"
 *
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ValidationError:
 *       type: object
 *       properties:
 *         error:
 *           type: boolean
 *           example: true
 *         statusCode:
 *           type: integer
 *           example: 422
 *         message:
 *           type: string
 *           example: "Validation failed"
 *
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ErrorResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: false
 *         statusCode:
 *           type: integer
 *         code:
 *           type: string
 *         message:
 *           type: string
 *
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     DeleteResponse:
 *       type: object
 *       description: Standard delete response
 *       properties:
 *         error:
 *           type: boolean
 *           example: false
 *         statusCode:
 *           type: integer
 *           example: 200
 *         data:
 *           type: object
 *           properties:
 *             message:
 *               type: string
 *               example: "Item deleted successfully"
 */

/** --------------------------------------
 * Sección de Autenticación
 * -------------------------------------- */
/**
 * @openapi
 * components:
 *   securitySchemes:
 *     bearerAuth:
 *       type: http
 *       scheme: bearer
 *       bearerFormat: JWT
 */

/** --------------------------------------
 * Sección de Events
 * -------------------------------------- */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseEventCreateUpdate:
 *       type: object
 *       properties:
 *         data:
 *           type: object
 *           properties:
 *             id:
 *               type: integer
 *               example: 1
 *             title:
 *               type: string
 *               maxLength: 50
 *               example: "Conference on AI"
 *             description:
 *               type: string
 *               maxLength: 200
 *               example: "A detailed discussion on the future of AI"
 *             speaker:
 *               type: string
 *               maxLength: 20
 *               nullable: true
 *               example: "John Doe"
 *             startTime:
 *               type: string
 *               maxLength: 5
 *               example: "09:00"
 *             endTime:
 *               type: string
 *               maxLength: 5
 *               example: "11:00"
 *             eventDate:
 *               type: string
 *               format: date-time
 *               example: "2025-06-15T00:00:00Z"
 *             createdBy:
 *               type: integer
 *               example: 5
 *             createdOn:
 *               type: string
 *               format: date-time
 *               example: "2025-03-10T14:30:00Z"
 *             updatedOn:
 *               type: string
 *               format: date-time
 *               nullable: true
 *               example: "2025-03-15T18:00:00Z"
 *             eventTypeId:
 *               type: integer
 *               example: 2
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     GetEventsTypes:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         description:
 *           type: string
 *           example: "Event type description"
 *         code:
 *           type: string
 *           example: "C01"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseGetEvents:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         title:
 *           type: string
 *           example: "Tech Conference 2025"
 *         description:
 *           type: string
 *           example: "An annual conference about emerging technologies."
 *         speaker:
 *           type: string
 *           nullable: true
 *           example: "John Doe"
 *         startTime:
 *           type: string
 *           example: "10:00"
 *         endTime:
 *           type: string
 *           example: "12:00"
 *         eventDate:
 *           type: string
 *           format: date-time
 *           example: "2025-06-15T00:00:00Z"
 *         createdBy:
 *           type: integer
 *           example: 123
 *         paymentMethod:
 *           type: string
 *           enum: [CASH, CARD, TRANSFER, OTHER]
 *           nullable: true
 *         providerId:
 *           type: integer
 *           nullable: true
 *         providerName:
 *           type: string
 *           nullable: true
 *         receiptUrl:
 *           type: string
 *           format: uri
 *           nullable: true
 *         createdOn:
 *           type: string
 *           format: date-time
 *           example: "2025-01-01T08:00:00Z"
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2025-02-01T10:30:00Z"
 *         eventTypeId:
 *           type: integer
 *           example: 2
 *         eventTypeCode:
 *           type: string
 *           example: "TECH"
 *         eventTypeDescription:
 *           type: string
 *           example: "Eventos relacionados con tecnología"
 *         userEventCreatedName:
 *           type: string
 *           example: "Admin"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     BodyEventCreateUpdate:
 *       type: object
 *       properties:
 *         title:
 *           type: string
 *           maxLength: 50
 *           example: "Tech Conference 2025"
 *         description:
 *           type: string
 *           maxLength: 200
 *           example: "An annual conference about emerging technologies."
 *         speaker:
 *           type: string
 *           maxLength: 20
 *           nullable: true
 *           example: "John Doe"
 *         startTime:
 *           type: string
 *           maxLength: 5
 *           example: "09:00"
 *         endTime:
 *           type: string
 *           maxLength: 5
 *           example: "17:00"
 *         eventDate:
 *           type: string
 *           format: date-time
 *           example: "2025-06-15T14:30:00Z"
 *           description: "Expected ISO-8601 DateTime (YYYY-MM-DDTHH:MM:SSZ)."
 *         type:
 *           type: integer
 *           format: int32
 *           example: 1
 */

/** --------------------------------------
 * Sección de News
 * -------------------------------------- */

/**
 * @openapi
 * components:
 *   schemas:
 *     NewsFilters:
 *       type: object
 *       properties:
 *         description:
 *           type: string
 *           minLength: 1
 *           maxLength: 30
 *           nullable: true
 *           example: "test1"
 *         statusCode:
 *           type: string
 *           minLength: 3
 *           maxLength: 3
 *           nullable: true
 *           example: "C01"
 *         fromDate:
 *           type: string
 *           format: date
 *           nullable: true
 *           example: "2024-08-05"
 *         toDate:
 *           type: string
 *           format: date
 *           nullable: true
 *           example: "2024-08-05"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseGetNews:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         closedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: null
 *         createdOn:
 *           type: string
 *           format: date-time
 *           example: "2024-08-05T00:19:58.867Z"
 *         pendingOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: null
 *         description:
 *           type: string
 *           example: "test1"
 *         document:
 *           type: string
 *           example: ""
 *         documentId:
 *           type: string
 *           nullable: true
 *           example: null
 *         statusId:
 *           type: integer
 *           example: 1
 *         closedBy:
 *           type: integer
 *           nullable: true
 *           example: 1
 *         pendingBy:
 *           type: integer
 *           nullable: true
 *           example: null
 *         createdBy:
 *           type: integer
 *           example: 1
 *         status:
 *           type: object
 *           properties:
 *             id:
 *               type: integer
 *               example: 1
 *             code:
 *               type: string
 *               example: "C01"
 *             description:
 *               type: string
 *               example: "ACTIVE"
 *         userNewsCreated:
 *           type: object
 *           properties:
 *             name:
 *               type: string
 *               example: "Admin"
 *         userNewsClosed:
 *           type: object
 *           properties:
 *             name:
 *               type: string
 *               example: "Admin"
 *         userNewsPending:
 *           type: object
 *           nullable: true
 *           example: null
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     BodyNewsCreate:
 *       type: object
 *       properties:
 *         description:
 *           type: string
 *           minLength: 1
 *           maxLength: 400
 *           example: "Noticia de última hora"
 *         statusId:
 *           type: integer
 *           example: 1
 *         statusCode:
 *           type: string
 *           maxLength: 3
 *           example: "ACT"
 *         document:
 *           type: string
 *           nullable: true
 *           example: "Base 64"
 *       required:
 *         - description
 *         - statusId
 *         - statusCode
 *
 *     ResponseNewsCreateUpdate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 123
 *         description:
 *           type: string
 *           example: "Noticia creada exitosamente"
 *         createdBy:
 *           type: integer
 *           example: 1
 *         createdOn:
 *           type: string
 *           format: date-time
 *           example: "2025-03-09T12:00:00Z"
 *         document:
 *           type: string
 *           nullable: true
 *           example: "Documento adjunto en base64"
 *         statusId:
 *           type: integer
 *           example: 1
 *         closedBy:
 *           type: integer
 *           nullable: true
 *           example: 1
 *         closedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example:  "2025-03-09T12:00:00Z"
 *         pendingBy:
 *           type: integer
 *           nullable: true
 *           example: 1
 *         pendingOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example:  "2025-03-09T12:00:00Z"
 *         documentId:
 *           type: string
 *           nullable: true
 *           example: null
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     NewsStatus:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         code:
 *           type: string
 *           maxLength: 3
 *           example: "C01"
 *         description:
 *           type: string
 *           maxLength: 10
 *           example: "ACTIVE"
 *     NewsStatusArray:
 *       type: array
 *       items:
 *         $ref: "#/components/schemas/NewsStatus"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     NewsUpdate:
 *       type: object
 *       required:
 *         - description
 *         - statusId
 *         - statusCode
 *       properties:
 *         description:
 *           type: string
 *           minLength: 1
 *           maxLength: 400
 *           example: "Noticia creada exitosamente"
 *         statusId:
 *           type: integer
 *           example: 1
 *         statusCode:
 *           type: string
 *           maxLength: 3
 *           example: "C01"
 *         document:
 *           type: string
 *           nullable: true
 *           example: "Documento adjunto en base64"
 */

/** --------------------------------------
 * Sección de Providers
 * -------------------------------------- */
/**
 * @openapi
 * components:
 *   schemas:
 *     ProvidersFilters:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *           minLength: 1
 *           maxLength: 80
 *           nullable: true
 *           example: "Proveedor ABC"
 *         status:
 *           type: boolean
 *           nullable: true
 *           example: true
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseGetProductProvider:
 *       type: object
 *       required:
 *         - id
 *         - code
 *         - name
 *         - createdOn
 *         - createdBy
 *         - status
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         code:
 *           type: string
 *           maxLength: 3
 *           example: "P01"
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "Proveedor ABC"
 *         createdOn:
 *           type: string
 *           format: date-time
 *           example: "2024-08-05T00:19:58.867Z"
 *         createdBy:
 *           type: integer
 *           example: 5
 *         updatedBy:
 *           type: integer
 *           nullable: true
 *           example: null
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: null
 *         status:
 *           type: boolean
 *           example: true
 *         contactName:
 *           type: string
 *           maxLength: 60
 *           nullable: true
 *           example: "Juan Pérez"
 *         contactEmail:
 *           type: string
 *           format: email
 *           maxLength: 80
 *           nullable: true
 *           example: "contacto@proveedor.com"
 *         contactPhone:
 *           type: string
 *           maxLength: 15
 *           nullable: true
 *           example: "+123456789"
 *         address:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "Av. Principal 123, Ciudad"
 *         userProductCreatedName:
 *           type: string
 *           nullable: true
 *           example: "Admin"
 *         userProductUpdatedName:
 *           type: string
 *           nullable: true
 *           example: "Editor"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     BodyProviderCreateUpdate:
 *       type: object
 *       required:
 *         - code
 *         - name
 *         - status
 *       properties:
 *         code:
 *           type: string
 *           maxLength: 3
 *           example: "C01"
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "Proveedor ABC"
 *         status:
 *           type: boolean
 *           example: true
 *         contactName:
 *           type: string
 *           maxLength: 60
 *           nullable: true
 *           example: "Juan Pérez"
 *         contactEmail:
 *           type: string
 *           maxLength: 80
 *           nullable: true
 *           example: "contacto@proveedor.com"
 *         contactPhone:
 *           type: string
 *           maxLength: 15
 *           nullable: true
 *           example: "+123456789"
 *         address:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "Av. Principal 123, Ciudad"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseProviderCreateUpdate:
 *       type: object
 *       required:
 *         - id
 *         - code
 *         - name
 *         - createdOn
 *         - createdBy
 *         - status
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         code:
 *           type: string
 *           maxLength: 3
 *           example: "P01"
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "Proveedor ABC"
 *         createdOn:
 *           type: string
 *           format: date-time
 *           example: "2024-08-05T00:19:58.867Z"
 *         createdBy:
 *           type: integer
 *           example: 5
 *         updatedBy:
 *           type: integer
 *           nullable: true
 *           example: null
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: null
 *         status:
 *           type: boolean
 *           example: true
 *         contactName:
 *           type: string
 *           maxLength: 60
 *           nullable: true
 *           example: "Juan Pérez"
 *         contactEmail:
 *           type: string
 *           format: email
 *           maxLength: 80
 *           nullable: true
 *           example: "contacto@proveedor.com"
 *         contactPhone:
 *           type: string
 *           maxLength: 15
 *           nullable: true
 *           example: "+123456789"
 *         address:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "Av. Principal 123, Ciudad"
 *         products:
 *           type: array
 *           items:
 *             $ref: "#/components/schemas/Product"
 */

/** --------------------------------------
 * Sección de settings
 * -------------------------------------- */

/**
 * @swagger
 * components:
 *   schemas:
 *     BodyProductCategoryCreate:
 *       type: object
 *       required:
 *         - description
 *         - code
 *       properties:
 *         description:
 *           type: string
 *           maxLength: 50
 *           description: Description of the product category
 *         code:
 *           type: string
 *           maxLength: 3
 *           description: Code of the product category
 *
 *     BodyProductCategoryUpdate:
 *       type: object
 *       properties:
 *         description:
 *           type: string
 *           maxLength: 50
 *           description: Description of the product category
 *         code:
 *           type: string
 *           maxLength: 3
 *           description: Code of the product category
 *
 *     ProductCategoryFilters:
 *       type: object
 *       properties:
 *         description:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *           description: Name to filter categories by
 *         code:
 *           type: string
 *           maxLength: 3
 *           nullable: true
 *           description: Code to filter categories by

 *
 *     ResponseGetProductCategories:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           description: Category ID
 *         code:
 *           type: string
 *           maxLength: 3
 *           description: Category unique code
 *         description:
 *           type: string
 *           maxLength: 50
 *           description: Category description
 *         createdOn:
 *           type: string
 *           format: date-time
 *           description: Creation date
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           description: Last update date

 *
 *     ResponseProductCategoryCreateUpdate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           description: Category ID
 *         code:
 *           type: string
 *           maxLength: 3
 *           description: Category unique code
 *         description:
 *           type: string
 *           maxLength: 50
 *           description: Category description
 *         status:
 *           type: boolean
 *           description: Category status
 *         createdOn:
 *           type: string
 *           format: date-time
 *           description: Creation date
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           description: Last update date
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     Settings:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *           description: Unique identifier for the settings
 *         displayEvents:
 *           type: boolean
 *           default: false
 *           description: Toggle for events display
 *         displayNotes:
 *           type: boolean
 *           default: false
 *           description: Toggle for notes display
 *         displayNews:
 *           type: boolean
 *           default: false
 *           description: Toggle for news display
 *         displayProfile:
 *           type: boolean
 *           default: false
 *           description: Toggle for profile display
 *         displayLanguage:
 *           type: boolean
 *           default: false
 *           description: Toggle for language display
 *         displayReports:
 *           type: boolean
 *           default: false
 *           description: Toggle for reports display
 *         displayPayroll:
 *           type: boolean
 *           default: false
 *           description: Toggle for payroll display
 *         displayStock:
 *           type: boolean
 *           default: false
 *           description: Toggle for stock display
 *         language:
 *           type: string
 *           maxLength: 2
 *           example: "en"
 *           description: Language code (e.g., en, es)
 *         userId:
 *           type: integer
 *           description: ID of the user who owns these settings
 *         createdOn:
 *           type: string
 *           format: date-time
 *           description: Creation timestamp
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Last update timestamp
 *
 *     SettingsResponse:
 *       type: object
 *       properties:
 *         data:
 *           type: object
 *           $ref: "#/components/schemas/Settings"
 *
 *     SettingsUpdate:
 *       type: object
 *       required:
 *         - language
 *       properties:
 *         displayEvents:
 *           type: boolean
 *         displayNotes:
 *           type: boolean
 *         displayNews:
 *           type: boolean
 *         displayProfile:
 *           type: boolean
 *         displayLanguage:
 *           type: boolean
 *         displayReports:
 *           type: boolean
 *         displayPayroll:
 *           type: boolean
 *         language:
 *           type: string
 *           maxLength: 2
 *           example: "en"
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     SettingsLanguage:
 *       type: object
 *       required:
 *         - language
 *       properties:
 *         language:
 *           type: string
 *           maxLength: 2
 *           example: "en"
 *         id:
 *           type: integer
 *           example: 1
 *           description: Unique identifier for the settings
 *
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     SettingsDisplay:
 *       type: object
 *       required:
 *         - displayEvents
 *         - displayNotes
 *         - displayNews
 *         - displayProfile
 *         - displayLanguage
 *         - displayReports
 *         - displayPayroll
 *         - displayStock
 *       properties:
 *         displayEvents:
 *           type: boolean
 *         displayNotes:
 *           type: boolean
 *         displayNews:
 *           type: boolean
 *         displayProfile:
 *           type: boolean
 *         displayLanguage:
 *           type: boolean
 *         displayReports:
 *           type: boolean
 *         displayPayroll:
 *           type: boolean
 *         displayStock:
 *           type: boolean
 *         id:
 *           type: integer
 *           example: 1
 *           description: Unique identifier for the settings
 */

/** --------------------------------------
 * Sección de Warehouse
 * -------------------------------------- */

/**
 * @swagger
 * components:
 *   schemas:
 *     WarehouseFilters:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *           example: "Main Warehouse"
 *         status:
 *           type: string
 *           enum: [ACTIVE, INACTIVE, MAINTENANCE]
 *           nullable: true
 *           example: "ACTIVE"
 *
 *     ResponseGetWarehouse:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         name:
 *           type: string
 *           maxLength: 50
 *           example: "Main Warehouse"
 *         description:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "Main storage facility"
 *         address:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "123 Storage St."
 *         status:
 *           type: string
 *           enum: [ACTIVE, INACTIVE, MAINTENANCE]
 *           example: "ACTIVE"
 *         createdOn:
 *           type: string
 *           format: date-time
 *           example: "2024-03-15T10:30:00Z"
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2024-03-17T10:30:00Z"
 *
 *     BodyWarehouseCreate:
 *       type: object
 *       required:
 *         - name
 *         - status
 *       properties:
 *         name:
 *           type: string
 *           maxLength: 50
 *           example: "Main Warehouse"
 *         description:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "Main storage facility"
 *         address:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "123 Storage St."
 *         status:
 *           type: string
 *           enum: [ACTIVE, INACTIVE, MAINTENANCE]
 *           example: "ACTIVE"
 *
 *     BodyWarehouseUpdate:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *           maxLength: 50
 *           example: "Main Warehouse"
 *         description:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "Main storage facility"
 *         address:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "123 Storage St."
 *         status:
 *           type: string
 *           enum: [ACTIVE, INACTIVE, MAINTENANCE]
 *           example: "ACTIVE"
 *
 *     ResponseWarehouseCreate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         name:
 *           type: string
 *           maxLength: 50
 *           example: "Main Warehouse"
 *         description:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "Main storage facility"
 *         address:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "123 Storage St."
 *         status:
 *           type: string
 *           enum: [ACTIVE, INACTIVE, MAINTENANCE]
 *           example: "ACTIVE"
 *         createdOn:
 *           type: string
 *           format: date-time
 *           example: "2024-03-15T10:30:00Z"
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: null
 *
 *
 *     ResponseWarehouseUpdate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         name:
 *           type: string
 *           maxLength: 50
 *           example: "Main Warehouse"
 *         description:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "Main storage facility"
 *         address:
 *           type: string
 *           maxLength: 120
 *           nullable: true
 *           example: "123 Storage St."
 *         status:
 *           type: string
 *           enum: [ACTIVE, INACTIVE, MAINTENANCE]
 *           example: "ACTIVE"
 *         createdOn:
 *           type: string
 *           format: date-time
 *           example: "2024-03-15T10:30:00Z"
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2024-03-17T10:30:00Z"
 */

/** --------------------------------------
 * Sección de Stock
 * -------------------------------------- */

/**
 * @swagger
 * components:
 *   schemas:
 *     ResponseGetStock:
 *       type: object
 *       required:
 *         - quantity
 *         - minimum
 *         - unitMeasure
 *         - productId
 *         - warehouseId
 *       properties:
 *         id:
 *           type: integer
 *           description: ID del registro de stock
 *         quantity:
 *           type: integer
 *           minimum: 0
 *           description: Cantidad de stock
 *         minimum:
 *           type: integer
 *           minimum: 0
 *           description: Cantidad mínima de stock
 *         maximum:
 *           type: integer
 *           minimum: 0
 *           description: Cantidad máxima de stock
 *         lot:
 *           type: string
 *           maxLength: 50
 *           description: Número de lote
 *         unitMeasure:
 *           type: string
 *           enum: [PIECES, KILOGRAMS, LITERS, METERS]
 *           description: Unidad de medida
 *         expirationDate:
 *           type: string
 *           format: date-time
 *           description: Fecha de expiración
 *         productId:
 *           type: integer
 *           description: ID del producto
 *         warehouseId:
 *           type: integer
 *           description: ID del almacén
 *         createdOn:
 *           type: string
 *           format: date-time
 *           description: Fecha de creación
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           description: Fecha de actualización
 *         createdBy:
 *           type: integer
 *           description: ID del usuario que creó el registro
 *         updatedBy:
 *           type: integer
 *           description: ID del usuario que actualizó el registro
 *         userStockCreatedName:
 *           type: string
 *           description: Nombre del usuario que creó el registro
 *         userStockUpdatedName:
 *           type: string
 *           description: Nombre del usuario que actualizó el registro
 *         productName:
 *           type: string
 *           description: Nombre del producto
 *         productPrice:
 *           type: number
 *           description: Precio del producto
 *         productCost:
 *           type: number
 *           description: Costo del producto
 *         unitCost:
 *           type: number
 *           nullable: true
 *           description: Costo unitario del lote
 *         warehouseName:
 *           type: string
 *           description: Nombre del almacén
 *         expirationStatus:
 *           type: string
 *           enum: [EXPIRED, NOT EXPIRED]
 *           description: Estado de expiración
 *         totalCost:
 *           type: number
 *           description: Costo total del stock
 *
 *     ResponseGetStockByProductId:
 *       type: object
 *       required:
 *         - quantity
 *         - minimum
 *         - unitMeasure
 *         - productId
 *         - warehouseId
 *       properties:
 *         id:
 *           type: integer
 *           description: ID del registro de stock
 *         quantity:
 *           type: integer
 *           minimum: 0
 *           description: Cantidad de stock
 *         minimum:
 *           type: integer
 *           minimum: 0
 *           description: Cantidad mínima de stock
 *         maximum:
 *           type: integer
 *           minimum: 0
 *           description: Cantidad máxima de stock
 *         lot:
 *           type: string
 *           maxLength: 50
 *           description: Número de lote
 *         unitMeasure:
 *           type: string
 *           enum: [PIECES, KILOGRAMS, LITERS, METERS]
 *           description: Unidad de medida
 *         expirationDate:
 *           type: string
 *           format: date-time
 *           description: Fecha de expiración
 *         productId:
 *           type: integer
 *           description: ID del producto
 *         warehouseId:
 *           type: integer
 *           description: ID del almacén
 *         createdOn:
 *           type: string
 *           format: date-time
 *           description: Fecha de creación
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           description: Fecha de actualización
 *         createdBy:
 *           type: integer
 *           description: ID del usuario que creó el registro
 *         updatedBy:
 *           type: integer
 *           description: ID del usuario que actualizó el registro
 *
 *     StockFilters:
 *       type: object
 *       properties:
 *         productId:
 *           type: string
 *           description: ID del producto para filtrar
 *         warehouseId:
 *           type: string
 *           description: ID del almacén para filtrar
 *         lot:
 *           type: string
 *           maxLength: 50
 *           description: Número de lote para filtrar
 *         unitMeasure:
 *           type: string
 *           enum: [PIECES, KILOGRAMS, LITERS, METERS]
 *           description: Unidad de medida para filtrar
 *         stocksExpirated:
 *           type: boolean
 *           description: Mostrar productos vencidos
 *         stocksLow:
 *           type: boolean
 *           description: Mostrar productos con stock bajo
 *
 *     ResponseStockCreateUpdate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           description: ID del registro de stock
 *         quantity:
 *           type: integer
 *           minimum: 0
 *           description: Cantidad de stock
 *         minimum:
 *           type: integer
 *           minimum: 0
 *           description: Cantidad mínima de stock
 *         maximum:
 *           type: integer
 *           minimum: 0
 *           description: Cantidad máxima de stock
 *         lot:
 *           type: string
 *           maxLength: 50
 *           description: Número de lote
 *         unitMeasure:
 *           type: string
 *           enum: [PIECES, KILOGRAMS, LITERS, METERS]
 *           description: Unidad de medida
 *         expirationDate:
 *           type: string
 *           format: date-time
 *           description: Fecha de expiración
 *         productId:
 *           type: integer
 *           description: ID del producto
 *         warehouseId:
 *           type: integer
 *           description: ID del almacén
 *         createdOn:
 *           type: string
 *           format: date-time
 *           description: Fecha de creación
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           description: Fecha de actualización
 *         createdBy:
 *           type: integer
 *           description: ID del usuario que creó el registro
 *         updatedBy:
 *           type: integer
 *           description: ID del usuario que actualizó el registro
 *
 *     BodyStockCreateUpdate:
 *       type: object
 *       required:
 *         - quantity
 *         - minimum
 *         - unitMeasure
 *         - productId
 *         - warehouseId
 *       properties:
 *         quantity:
 *           type: integer
 *           description: Cantidad de stock
 *         minimum:
 *           type: integer
 *           description: Cantidad mínima de stock
 *         maximum:
 *           type: integer
 *           description: Cantidad máxima de stock
 *         lot:
 *           type: string
 *           description: Número de lote
 *         expirationDate:
 *           type: string
 *           format: date-time
 *           description: Fecha de expiración
 *         productId:
 *           type: integer
 *           description: ID del producto
 *         warehouseId:
 *           type: integer
 *           description: ID del almacén
 *         unitMeasure:
 *           type: string
 *           enum: [PIECES, KILOGRAMS, LITERS, METERS]
 *           description: Unidad de medida
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     ResponseGetStockAlerts:
 *       type: object
 *       properties:
 *         expired:
 *           type: integer
 *           description: Cantidad de productos vencidos
 *         lowStock:
 *           type: integer
 *           description: Cantidad de productos con stock bajo
 */

/** --------------------------------------
 * Sección de Inventory Movement
 * -------------------------------------- */
/**
 * @openapi
 * components:
 *   schemas:
 *     Product:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         sku:
 *           type: string
 *         name:
 *           type: string
 *         price:
 *           type: number
 *         cost:
 *           type: number
 *         description:
 *           type: string
 *         barCode:
 *           type: string
 *         minOrderQuantity:
 *           type: integer
 *           nullable: true
 *         leadTimeDays:
 *           type: integer
 *           nullable: true
 *         taxRate:
 *           type: number
 *           nullable: true
 *         productCategoryId:
 *           type: integer
 *         productProviderId:
 *           type: integer
 *         productStatusId:
 *           type: integer
 *         createdOn:
 *           type: string
 *           format: date-time
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *
 *     Warehouse:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         name:
 *           type: string
 *         description:
 *           type: string
 *         address:
 *           type: string
 *         status:
 *           type: string
 *           enum: [ACTIVE, INACTIVE, MAINTENANCE]
 *         createdOn:
 *           type: string
 *           format: date-time
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *
 *     InventoryMovementFilters:
 *       type: object
 *       properties:
 *         productId:
 *           type: integer
 *           description: Filter by product ID
 *         warehouseId:
 *           type: integer
 *           description: Filter by warehouse ID
 *         type:
 *           type: string
 *           enum: [ENTRY, EXIT, TRANSFERENCE, ADJUSTMENT]
 *           description: Filter by movement type
 *         startDate:
 *           type: string
 *           format: date-time
 *           description: Filter by start date
 *         endDate:
 *           type: string
 *           format: date-time
 *           description: Filter by end date
 *
 *     BodyInventoryMovementCreate:
 *       type: object
 *       required:
 *         - productId
 *         - warehouseId
 *         - quantity
 *         - type
 *       properties:
 *         productId:
 *           type: integer
 *           description: ID of the product
 *         warehouseId:
 *           type: integer
 *           description: ID of the warehouse
 *         quantity:
 *           type: integer
 *           description: Quantity of the movement
 *         type:
 *           type: string
 *           enum: [ENTRY, EXIT, TRANSFERENCE, ADJUSTMENT]
 *           description: Type of movement
 *         reason:
 *           type: string
 *           maxLength: 200
 *           description: Reason for the movement
 *         purchaseId:
 *           type: integer
 *           description: ID of the related purchase (optional)
 *         saleId:
 *           type: integer
 *           description: ID of the related sale (optional)
 *
 *     BodyInventoryMovementUpdate:
 *       type: object
 *       properties:
 *         productId:
 *           type: integer
 *           description: ID of the product
 *         warehouseId:
 *           type: integer
 *           description: ID of the warehouse
 *         quantity:
 *           type: integer
 *           description: Quantity of the movement
 *         type:
 *           type: string
 *           enum: [ENTRY, EXIT, TRANSFERENCE, ADJUSTMENT]
 *           description: Type of movement
 *         reason:
 *           type: string
 *           maxLength: 200
 *           description: Reason for the movement
 *         purchaseId:
 *           type: integer
 *           description: ID of the related purchase (optional)
 *         saleId:
 *           type: integer
 *           description: ID of the related sale (optional)
 *
 *     ResponseGetInventoryMovement:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         productId:
 *           type: integer
 *         warehouseId:
 *           type: integer
 *         quantity:
 *           type: integer
 *         type:
 *           type: string
 *           enum: [ENTRY, EXIT, TRANSFERENCE, ADJUSTMENT]
 *         reason:
 *           type: string
 *         createdOn:
 *           type: string
 *           format: date-time
 *         createdBy:
 *           type: integer
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         updatedBy:
 *           type: integer
 *           nullable: true
 *         purchaseId:
 *           type: integer
 *           nullable: true
 *         saleId:
 *           type: integer
 *           nullable: true
 *         product:
 *           $ref: '#/components/schemas/Product'
 *         warehouse:
 *           $ref: '#/components/schemas/Warehouse'
 *
 *     ResponseInventoryMovementCreate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         productId:
 *           type: integer
 *         warehouseId:
 *           type: integer
 *         quantity:
 *           type: integer
 *         type:
 *           type: string
 *           enum: [ENTRY, EXIT, TRANSFERENCE, ADJUSTMENT]
 *         reason:
 *           type: string
 *         createdOn:
 *           type: string
 *           format: date-time
 *         createdBy:
 *           type: integer
 *         product:
 *           $ref: '#/components/schemas/Product'
 *         warehouse:
 *           $ref: '#/components/schemas/Warehouse'
 *
 *     ResponseInventoryMovementUpdate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         productId:
 *           type: integer
 *         warehouseId:
 *           type: integer
 *         quantity:
 *           type: integer
 *         type:
 *           type: string
 *           enum: [ENTRY, EXIT, TRANSFERENCE, ADJUSTMENT]
 *         reason:
 *           type: string
 *         createdOn:
 *           type: string
 *           format: date-time
 *         createdBy:
 *           type: integer
 *         updatedOn:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: integer
 *         product:
 *           $ref: '#/components/schemas/Product'
 *         warehouse:
 *           $ref: '#/components/schemas/Warehouse'
 */

/** --------------------------------------
 * Sección de Purchase
 * -------------------------------------- */
/**
 * @openapi
 * components:
 *   schemas:
 *     PurchaseFilters:
 *       type: object
 *       properties:
 *         providerId:
 *           type: integer
 *           description: Filter by provider ID
 *         status:
 *           type: string
 *           enum: [PENDING, RECEIVED, PAID, CANCELLED]
 *           description: Filter by lifecycle status
 *         startDate:
 *           type: string
 *           format: date-time
 *           description: Filter by start date
 *         endDate:
 *           type: string
 *           format: date-time
 *           description: Filter by end date
 *         minTotal:
 *           type: number
 *           minimum: 0
 *           description: Filter by minimum total
 *         maxTotal:
 *           type: number
 *           minimum: 0
 *           description: Filter by maximum total
 *         page:
 *           type: integer
 *           description: Page number (1-based)
 *         limit:
 *           type: integer
 *           description: Items per page
 *
 *     PurchaseDetail:
 *       type: object
 *       required:
 *         - productId
 *         - quantity
 *         - price
 *       properties:
 *         productId:
 *           type: integer
 *           description: ID of the product
 *         quantity:
 *           type: integer
 *           minimum: 1
 *           description: Quantity of the product
 *         price:
 *           type: number
 *           minimum: 0
 *           description: Price per unit
 *
 *     BodyPurchaseCreate:
 *       type: object
 *       required:
 *         - providerId
 *         - total
 *         - details
 *       properties:
 *         providerId:
 *           type: integer
 *           description: ID of the provider
 *         total:
 *           type: number
 *           minimum: 0
 *           description: Total amount of the purchase
 *         paymentMethod:
 *           type: string
 *           enum: [CASH, CARD, TRANSFER, OTHER]
 *           nullable: true
 *           description: How the purchase was paid (optional at creation)
 *         invoiceNumber:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *           description: Invoice number, unique per provider
 *         details:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PurchaseDetail'
 *           minItems: 1
 *           description: List of purchase details
 *
 *     ResponseGetPurchase:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         providerId:
 *           type: integer
 *         total:
 *           type: number
 *         status:
 *           type: string
 *           enum: [PENDING, RECEIVED, PAID, CANCELLED]
 *         paymentMethod:
 *           type: string
 *           enum: [CASH, CARD, TRANSFER, OTHER]
 *           nullable: true
 *         paidAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         invoiceNumber:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *         createdOn:
 *           type: string
 *           format: date-time
 *         createdBy:
 *           type: integer
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         updatedBy:
 *           type: integer
 *           nullable: true
 *         provider:
 *           $ref: '#/components/schemas/ResponseGetProductProvider'
 *         purchaseDetail:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: integer
 *               productId:
 *                 type: integer
 *               quantity:
 *                 type: integer
 *               price:
 *                 type: number
 *               product:
 *                 $ref: '#/components/schemas/Product'
 *
 *     ResponsePurchaseCreate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         providerId:
 *           type: integer
 *         total:
 *           type: number
 *         status:
 *           type: string
 *           enum: [PENDING, RECEIVED, PAID, CANCELLED]
 *         paymentMethod:
 *           type: string
 *           enum: [CASH, CARD, TRANSFER, OTHER]
 *           nullable: true
 *         paidAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         invoiceNumber:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *         createdOn:
 *           type: string
 *           format: date-time
 *         createdBy:
 *           type: integer
 *         provider:
 *           $ref: '#/components/schemas/ResponseGetProductProvider'
 *         purchaseDetail:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: integer
 *               productId:
 *                 type: integer
 *               quantity:
 *                 type: integer
 *               price:
 *                 type: number
 *               product:
 *                 $ref: '#/components/schemas/Product'
 *
 *     ResponsePurchaseUpdate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         providerId:
 *           type: integer
 *         total:
 *           type: number
 *         status:
 *           type: string
 *           enum: [PENDING, RECEIVED, PAID, CANCELLED]
 *         paymentMethod:
 *           type: string
 *           enum: [CASH, CARD, TRANSFER, OTHER]
 *           nullable: true
 *         paidAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         invoiceNumber:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *         createdOn:
 *           type: string
 *           format: date-time
 *         createdBy:
 *           type: integer
 *         updatedOn:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: integer
 *         provider:
 *           $ref: '#/components/schemas/ResponseGetProductProvider'
 *         purchaseDetail:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: integer
 *               productId:
 *                 type: integer
 *               quantity:
 *                 type: integer
 *               price:
 *                 type: number
 *               product:
 *                 $ref: '#/components/schemas/Product'
 *
 *     BodyPurchaseStatus:
 *       type: object
 *       required:
 *         - status
 *       properties:
 *         status:
 *           type: string
 *           enum: [PENDING, RECEIVED, PAID, CANCELLED]
 *           description: Target status; RECEIVED->PAID stamps paidAt and CANCELLED reverses linked inventory movements
 *         paymentMethod:
 *           type: string
 *           enum: [CASH, CARD, TRANSFER, OTHER]
 *           nullable: true
 *         invoiceNumber:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 */

/** --------------------------------------
 * Sección de Clients
 * -------------------------------------- */
/**
 * @openapi
 * components:
 *   schemas:
 *     ClientFilters:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *           maxLength: 100
 *           nullable: true
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           nullable: true
 *           example: "john@example.com"

 *
 *     ResponseGetClient:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           example: "john@example.com"
 *         phone:
 *           type: string
 *           maxLength: 15
 *           example: "+1234567890"
 *         address:
 *           type: string
 *           maxLength: 120
 *           example: "123 Main St"
 *         createdOn:
 *           type: string
 *           format: date-time
 *           example: "2024-03-15T10:30:00Z"
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2024-03-17T10:30:00Z"
 *         createdBy:
 *           type: integer
 *           example: 1
 *         updatedBy:
 *           type: integer
 *           nullable: true
 *           example: 1
 *         userClientCreatedName:
 *           type: string
 *           example: "Admin"
 *         userClientUpdatedName:
 *           type: string
 *           nullable: true
 *           example: "Editor"
 *
 *     BodyClientCreateUpdate:
 *       type: object
 *       required:
 *         - name
 *         - email
 *         - phone
 *         - address
 *       properties:
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           example: "john@example.com"
 *         phone:
 *           type: string
 *           maxLength: 15
 *           example: "+1234567890"
 *         address:
 *           type: string
 *           maxLength: 120
 *           example: "123 Main St"
 *
 *
 *     ResponseClientCreateUpdate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           example: "john@example.com"
 *         phone:
 *           type: string
 *           maxLength: 15
 *           example: "+1234567890"
 *         address:
 *           type: string
 *           maxLength: 120
 *           example: "123 Main St"
 *         createdOn:
 *           type: string
 *           format: date-time
 *           example: "2024-03-15T10:30:00Z"
 *         createdBy:
 *           type: integer
 *           example: 1
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           example: "2024-03-17T10:30:00Z"
 *         updatedBy:
 *           type: integer
 *           example: 1
 *

 */

/** --------------------------------------
 * Sección de Sale
 * -------------------------------------- */
/**
 * @openapi
 * components:
 *   schemas:
 *     SaleFilters:
 *       type: object
 *       properties:
 *         clientId:
 *           type: integer
 *           description: Filter by client ID
 *         status:
 *           type: string
 *           enum: [PENDING, PAID, CANCELLED, REFUNDED]
 *           description: Filter by lifecycle status
 *         startDate:
 *           type: string
 *           format: date-time
 *           description: Filter by start date
 *         endDate:
 *           type: string
 *           format: date-time
 *           description: Filter by end date
 *         minTotal:
 *           type: number
 *           minimum: 0
 *           description: Filter by minimum total
 *         maxTotal:
 *           type: number
 *           minimum: 0
 *           description: Filter by maximum total
 *         page:
 *           type: integer
 *           description: Page number (1-based)
 *         limit:
 *           type: integer
 *           description: Items per page
 *
 *     SaleDetail:
 *       type: object
 *       required:
 *         - productId
 *         - quantity
 *         - price
 *       properties:
 *         productId:
 *           type: integer
 *           description: ID of the product
 *         quantity:
 *           type: integer
 *           minimum: 1
 *           description: Quantity of the product
 *         price:
 *           type: number
 *           minimum: 0
 *           description: Price per unit
 *
 *     BodySaleCreateUpdate:
 *       type: object
 *       required:
 *         - clientId
 *         - total
 *         - details
 *       properties:
 *         clientId:
 *           type: integer
 *           description: ID of the client
 *         total:
 *           type: number
 *           minimum: 0
 *           description: Total amount of the sale
 *         paymentMethod:
 *           type: string
 *           enum: [CASH, CARD, TRANSFER, OTHER]
 *           nullable: true
 *           description: How the sale was paid (optional at creation)
 *         invoiceNumber:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *           description: Invoice number, globally unique
 *         details:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/SaleDetail'
 *           minItems: 1
 *           description: List of sale details
 *
 *     ResponseGetSale:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         clientId:
 *           type: integer
 *         total:
 *           type: number
 *         status:
 *           type: string
 *           enum: [PENDING, PAID, CANCELLED, REFUNDED]
 *         paymentMethod:
 *           type: string
 *           enum: [CASH, CARD, TRANSFER, OTHER]
 *           nullable: true
 *         paidAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         invoiceNumber:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *         createdOn:
 *           type: string
 *           format: date-time
 *         createdBy:
 *           type: integer
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         updatedBy:
 *           type: integer
 *           nullable: true
 *         client:
 *           $ref: '#/components/schemas/ResponseGetClient'
 *         saleDetail:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: integer
 *               productId:
 *                 type: integer
 *               quantity:
 *                 type: integer
 *               price:
 *                 type: number
 *
 *     ResponseSaleCreateUpdate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         clientId:
 *           type: integer
 *         total:
 *           type: number
 *         status:
 *           type: string
 *           enum: [PENDING, PAID, CANCELLED, REFUNDED]
 *         paymentMethod:
 *           type: string
 *           enum: [CASH, CARD, TRANSFER, OTHER]
 *           nullable: true
 *         paidAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         invoiceNumber:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *         createdOn:
 *           type: string
 *           format: date-time
 *         createdBy:
 *           type: integer
 *         saleDetail:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: integer
 *               productId:
 *                 type: integer
 *               quantity:
 *                 type: integer
 *               price:
 *                 type: number
 *
 *     BodySaleStatus:
 *       type: object
 *       required:
 *         - status
 *       properties:
 *         status:
 *           type: string
 *           enum: [PENDING, PAID, CANCELLED, REFUNDED]
 *           description: Target status; PAID stamps paidAt, while CANCELLED and REFUNDED reverse the linked inventory movements
 *         paymentMethod:
 *           type: string
 *           enum: [CASH, CARD, TRANSFER, OTHER]
 *           nullable: true
 *         invoiceNumber:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 */

// {{ Expenses Schemas START }}
/** --------------------------------------
 * Sección de Expenses
 * -------------------------------------- */
/**
 * @openapi
 * components:
 *   schemas:
 *     ExpenseFilters:
 *       type: object
 *       properties:
 *         description:
 *           type: string
 *           maxLength: 255
 *           nullable: true
 *           example: "Office Supplies"
 *         category:
 *           type: string
 *           maxLength: 100
 *           nullable: true
 *           example: "Stationery"
 *         fromDate:
 *           type: string
 *           format: date-time # Or date if only date part is used
 *           nullable: true
 *           description: "Filter expenses from this date"
 *         toDate:
 *           type: string
 *           format: date-time # Or date
 *           nullable: true
 *           description: "Filter expenses up to this date"
 *         minTotal:
 *           type: number
 *           format: float # Use float for precision
 *           minimum: 0
 *           nullable: true
 *           description: "Minimum total amount for expenses"
 *         maxTotal:
 *           type: number
 *           format: float
 *           minimum: 0 # Or reference minTotal if supported by OpenAPI spec version for complex validation
 *           nullable: true
 *           description: "Maximum total amount for expenses"
 *
 *     ResponseGetExpense:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid # Indicate CUID format
 *           example: "clxkj234s0000m9qr8p5hfg8a"
 *         description:
 *           type: string
 *           maxLength: 255
 *           example: "Monthly Rent Payment"
 *         total:
 *           type: number
 *           example: 1200.50
 *         category:
 *           type: string
 *           maxLength: 100
 *           example: "Office Space"
 *         createdOn:
 *           type: string
 *           format: date-time
 *           example: "2025-04-01T10:00:00Z"
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2025-04-02T11:30:00Z"
 *         createdBy:
 *           type: integer
 *           example: 1
 *         updatedBy:
 *           type: integer
 *           nullable: true
 *           example: 2
 *         userExpenseCreatedName:
 *           type: string
 *           nullable: true
 *           example: "John Doe"
 *         userExpenseUpdatedName:
 *           type: string
 *           nullable: true
 *           example: "Jane Smith"
 *
 *     BodyExpenseCreateUpdate:
 *       type: object
 *       required:
 *         - description
 *         - total
 *         - category
 *       properties:
 *         description:
 *           type: string
 *           maxLength: 255
 *           example: "New Marketing Campaign"
 *         total:
 *           type: number
 *           format: decimal
 *           minimum: 0.01 # Expenses should be positive
 *           example: 500.75
 *         category:
 *           type: string
 *           enum: [RENTAL, UTILITIES, SALARIES, SUPPLIES, TRANSPORT, MAINTENANCE, MARKETING, SOFTWARE, PROFESSIONAL_SERVICES, TAXES, BANK_FEES, TRAVEL, TRAINING, OTHER]
 *           maxLength: 100
 *           example: "MARKETING"
 *         paymentMethod:
 *           type: string
 *           enum: [CASH, CARD, TRANSFER, OTHER]
 *           nullable: true
 *           example: "TRANSFER"
 *         providerId:
 *           type: integer
 *           nullable: true
 *           example: 1
 *         receiptUrl:
 *           type: string
 *           format: uri
 *           maxLength: 2048
 *           nullable: true
 *           example: "https://files.example.com/receipts/123.pdf"
 *
 *     ResponseExpenseCreateUpdate: # Can be the same as ResponseGetExpense if all fields are returned
 *       allOf: # Or define it explicitly if there are differences
 *         - $ref: '#/components/schemas/ResponseGetExpense'
 */
// {{ Expenses Schemas END }}

/** --------------------------------------
 * Sección de Users
 * -------------------------------------- */
/**
 * @openapi
 * components:
 *   schemas:
 *     UserFilters:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *           maxLength: 100
 *           nullable: true
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           nullable: true
 *           example: "john@example.com"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseGetUser:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           example: "john@example.com"
 *         address:
 *           type: string
 *           maxLength: 250
 *           nullable: true
 *           example: "123 Main St"
 *         birthday:
 *           type: string
 *           format: date-time
 *           example: "1990-01-01T00:00:00Z"
 *         city:
 *           type: string
 *           maxLength: 35
 *           nullable: true
 *           example: "Anytown"
 *         isAdmin:
 *           type: boolean
 *           example: false
 *         picture:
 *           type: string
 *           nullable: true
 *           example: "url/to/picture"
 *         document:
 *           type: string
 *           nullable: true
 *           example: "123456789"
 *         lastUpdatedBy:
 *           type: integer
 *           example: 1
 *         lastUpdatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2025-05-12T00:00:00Z"
 *         roleId:
 *           type: integer
 *           example: 1
 *         socialSecurity:
 *           type: string
 *           maxLength: 9
 *           example: "123456789"
 *         startDate:
 *           type: string
 *           format: date-time
 *           example: "2020-01-01T00:00:00Z"
 *         state:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *           example: "CA"
 *         statusId:
 *           type: integer
 *           example: 1
 *         telephone:
 *           type: string
 *           maxLength: 15
 *           example: "555-123-4567"
 *         zipcode:
 *           type: string
 *           maxLength: 9
 *           example: "90210"
 *         userPermitId:
 *           type: integer
 *           example: 1
 *         roleDescription:
 *           type: string
 *           example: "Administrator"
 *         statusDescription:
 *           type: string
 *           example: "Active"
 *         userPermitAccessConfiguration:
 *           type: boolean
 *           example: true
 *         userPermitAccessNews:
 *           type: boolean
 *           example: false
 *         lastUpdatedByName:
 *           type: string
 *           example: "Admin User"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     BodyUserCreateUpdate:
 *       type: object
 *       required:
 *         - name
 *         - email
 *         - password
 *         - birthday
 *         - roleId
 *         - socialSecurity
 *         - startDate
 *         - statusId
 *         - telephone
 *         - zipcode
 *         - userPermitId
 *       properties:
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           example: "john@example.com"
 *         password:
 *           type: string
 *           maxLength: 100
 *           example: "securePassword"
 *         address:
 *           type: string
 *           maxLength: 250
 *           nullable: true
 *           example: "123 Main St"
 *         birthday:
 *           type: string
 *           format: date-time
 *           example: "1990-01-01T00:00:00Z"
 *         city:
 *           type: string
 *           maxLength: 35
 *           nullable: true
 *           example: "Anytown"
 *         isAdmin:
 *           type: boolean
 *           example: false
 *         picture:
 *           type: string
 *           nullable: true
 *           example: "url/to/picture"
 *         document:
 *           type: string
 *           nullable: true
 *           example: "123456789"
 *         roleId:
 *           type: integer
 *           example: 1
 *         socialSecurity:
 *           type: string
 *           maxLength: 9
 *           example: "123456789"
 *         startDate:
 *           type: string
 *           format: date-time
 *           example: "2020-01-01T00:00:00Z"
 *         state:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *           example: "CA"
 *         statusId:
 *           type: integer
 *           example: 1
 *         telephone:
 *           type: string
 *           maxLength: 15
 *           example: "555-123-4567"
 *         zipcode:
 *           type: string
 *           maxLength: 9
 *           example: "90210"
 *         userPermitId:
 *           type: integer
 *           example: 1
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseUserCreateUpdate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           example: "john@example.com"
 *         address:
 *           type: string
 *           maxLength: 250
 *           nullable: true
 *           example: "123 Main St"
 *         birthday:
 *           type: string
 *           format: date-time
 *           example: "1990-01-01T00:00:00Z"
 *         city:
 *           type: string
 *           maxLength: 35
 *           nullable: true
 *           example: "Anytown"
 *         isAdmin:
 *           type: boolean
 *           example: false
 *         picture:
 *           type: string
 *           nullable: true
 *           example: "url/to/picture"
 *         document:
 *           type: string
 *           nullable: true
 *           example: "123456789"
 *         lastUpdatedBy:
 *           type: integer
 *           example: 1
 *         lastUpdatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2025-05-12T00:00:00Z"
 *         roleId:
 *           type: integer
 *           example: 1
 *         socialSecurity:
 *           type: string
 *           maxLength: 9
 *           example: "123456789"
 *         startDate:
 *           type: string
 *           format: date-time
 *           example: "2020-01-01T00:00:00Z"
 *         state:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *           example: "CA"
 *         statusId:
 *           type: integer
 *           example: 1
 *         telephone:
 *           type: string
 *           maxLength: 15
 *           example: "555-123-4567"
 *         zipcode:
 *           type: string
 *           maxLength: 9
 *           example: "90210"
 *         userPermitId:
 *           type: integer
 *           example: 1
 */

/** --------------------------------------
 * Sección de ClientOrder
 * -------------------------------------- */

/**
 * @openapi
 * components:
 *   schemas:
 *     clientOrderStatus:
 *       type: string
 *       description: Estado del ciclo de vida de la orden
 *       enum:
 *         - PENDING
 *         - PROCESSING
 *         - SHIPPED
 *         - RECEIVED
 *         - COMPLETED
 *         - CANCELLED
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     clientOrderFiltersSchema:
 *       type: object
 *       properties:
 *         clientId:
 *           type: integer
 *           minimum: 1
 *           nullable: true
 *           description: Client ID
 *         status:
 *           $ref: '#/components/schemas/clientOrderStatus'
 *         limit:
 *           type: integer
 *           minimum: 1
 *           description: Page size (clamped by the server)
 *         page:
 *           type: integer
 *           minimum: 1
 *           description: 1-based page number
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     clientOrderDetailSchema:
 *       type: object
 *       required:
 *         - productId
 *         - quantity
 *         - unitPrice
 *       properties:
 *         productId:
 *           type: integer
 *           minimum: 1
 *           description: Product ID
 *         quantity:
 *           type: integer
 *           minimum: 1
 *           description: Quantity (integer, >= 1)
 *         unitPrice:
 *           type: number
 *           minimum: 0
 *           multipleOf: 0.01
 *           description: Unit price con máximo 2 decimales (RN-ORD-001)
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     clientOrderCreateSchema:
 *       type: object
 *       required:
 *         - clientId
 *         - details
 *       properties:
 *         clientId:
 *           type: integer
 *           minimum: 1
 *           description: Client ID
 *         status:
 *           $ref: '#/components/schemas/clientOrderStatus'
 *         notes:
 *           type: string
 *           maxLength: 500
 *           nullable: true
 *           description: Order Notes
 *         expectedDeliveryDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Fecha de entrega esperada
 *         deliveredOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Solo ADMIN puede fijarla manualmente (RN-ORD-005b)
 *         details:
 *           type: array
 *           minItems: 1
 *           items:
 *             $ref: '#/components/schemas/clientOrderDetailSchema'
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     clientOrderUpdateSchema:
 *       type: object
 *       properties:
 *         clientId:
 *           type: integer
 *           minimum: 1
 *           description: Client ID
 *         status:
 *           $ref: '#/components/schemas/clientOrderStatus'
 *         notes:
 *           type: string
 *           maxLength: 500
 *           nullable: true
 *           description: Order Notes
 *         expectedDeliveryDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Fecha de entrega esperada
 *         deliveredOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Solo ADMIN puede fijarla manualmente (RN-ORD-005b)
 *         details:
 *           type: array
 *           minItems: 1
 *           items:
 *             $ref: '#/components/schemas/clientOrderDetailSchema'
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseGetClientOrderDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           description: Detail line ID
 *         orderId:
 *           type: integer
 *           description: Client Order ID
 *         productId:
 *           type: integer
 *           description: Product ID
 *         quantity:
 *           type: integer
 *           description: Quantity
 *         unitPrice:
 *           type: string
 *           description: Precio unitario Decimal(18,2) serializado como string
 *           example: "5.00"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseGetClientOrder:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           description: Client Order ID
 *         clientId:
 *           type: integer
 *           description: Client ID
 *         status:
 *           $ref: '#/components/schemas/clientOrderStatus'
 *         notes:
 *           type: string
 *           nullable: true
 *           description: Order Notes
 *         total:
 *           type: string
 *           description: Total persistido Decimal(18,2) serializado como string
 *           example: "13.50"
 *         expectedDeliveryDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Fecha de entrega esperada
 *         deliveredOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Fecha real de entrega
 *         createdOn:
 *           type: string
 *           format: date-time
 *           description: Creation Timestamp
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Update Timestamp
 *         saleId:
 *           type: integer
 *           nullable: true
 *           description: Sale ID (solo lo escribe el servicio de conversión)
 *         details:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ResponseGetClientOrderDetail'
 */

/** --------------------------------------
 * Sección de ProviderOrder
 * -------------------------------------- */

/**
 * @openapi
 * components:
 *   schemas:
 *     providerOrderFiltersSchema:
 *       type: object
 *       properties:
 *         supplierId:
 *           type: integer
 *           minimum: 1
 *           nullable: true
 *           description: Provider ID
 *         status:
 *           $ref: '#/components/schemas/clientOrderStatus'
 *         limit:
 *           type: integer
 *           minimum: 1
 *           description: Page size (clamped by the server)
 *         page:
 *           type: integer
 *           minimum: 1
 *           description: 1-based page number
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     providerOrderDetailSchema:
 *       type: object
 *       required:
 *         - productId
 *         - quantity
 *         - estimatedPrice
 *       properties:
 *         productId:
 *           type: integer
 *           minimum: 1
 *           description: Product ID
 *         quantity:
 *           type: integer
 *           minimum: 1
 *           description: Quantity (integer, >= 1)
 *         estimatedPrice:
 *           type: number
 *           minimum: 0
 *           multipleOf: 0.01
 *           description: Precio estimado con máximo 2 decimales (RN-ORD-001)
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     providerOrderCreateSchema:
 *       type: object
 *       required:
 *         - supplierId
 *         - details
 *       properties:
 *         supplierId:
 *           type: integer
 *           minimum: 1
 *           description: Provider ID
 *         status:
 *           $ref: '#/components/schemas/clientOrderStatus'
 *         notes:
 *           type: string
 *           maxLength: 500
 *           nullable: true
 *           description: Order Notes
 *         expectedDeliveryDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Fecha de entrega esperada
 *         deliveredOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Solo ADMIN puede fijarla manualmente (RN-ORD-005b)
 *         details:
 *           type: array
 *           minItems: 1
 *           items:
 *             $ref: '#/components/schemas/providerOrderDetailSchema'
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     providerOrderUpdateSchema:
 *       type: object
 *       properties:
 *         supplierId:
 *           type: integer
 *           minimum: 1
 *           description: Provider ID
 *         status:
 *           $ref: '#/components/schemas/clientOrderStatus'
 *         notes:
 *           type: string
 *           maxLength: 500
 *           nullable: true
 *           description: Order Notes
 *         expectedDeliveryDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Fecha de entrega esperada
 *         deliveredOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Solo ADMIN puede fijarla manualmente (RN-ORD-005b)
 *         details:
 *           type: array
 *           minItems: 1
 *           items:
 *             $ref: '#/components/schemas/providerOrderDetailSchema'
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseGetProviderOrderDetail:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           description: Detail line ID
 *         orderId:
 *           type: integer
 *           description: Provider Order ID
 *         productId:
 *           type: integer
 *           description: Product ID
 *         quantity:
 *           type: integer
 *           description: Quantity
 *         estimatedPrice:
 *           type: string
 *           description: Precio estimado Decimal(18,2) serializado como string
 *           example: "5.00"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseGetProviderOrder:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           description: Provider Order ID
 *         supplierId:
 *           type: integer
 *           description: Provider ID
 *         status:
 *           $ref: '#/components/schemas/clientOrderStatus'
 *         notes:
 *           type: string
 *           nullable: true
 *           description: Order Notes
 *         total:
 *           type: string
 *           description: Total persistido Decimal(18,2) serializado como string
 *           example: "13.50"
 *         expectedDeliveryDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Fecha de entrega esperada
 *         deliveredOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Fecha real de entrega
 *         createdOn:
 *           type: string
 *           format: date-time
 *           description: Creation Timestamp
 *         updatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Update Timestamp
 *         purchaseId:
 *           type: integer
 *           nullable: true
 *           description: Purchase ID (solo lo escribe el servicio de conversión)
 *         details:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/ResponseGetProviderOrderDetail'
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     UserFilters:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *           maxLength: 100
 *           nullable: true
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           nullable: true
 *           example: "john@example.com"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseGetUser:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           example: "john@example.com"
 *         address:
 *           type: string
 *           maxLength: 250
 *           nullable: true
 *           example: "123 Main St"
 *         birthday:
 *           type: string
 *           format: date-time
 *           example: "1990-01-01T00:00:00Z"
 *         city:
 *           type: string
 *           maxLength: 35
 *           nullable: true
 *           example: "Anytown"
 *         isAdmin:
 *           type: boolean
 *           example: false
 *         picture:
 *           type: string
 *           nullable: true
 *           example: "url/to/picture"
 *         document:
 *           type: string
 *           nullable: true
 *           example: "123456789"
 *         lastUpdatedBy:
 *           type: integer
 *           example: 1
 *         lastUpdatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2025-05-12T00:00:00Z"
 *         roleId:
 *           type: integer
 *           example: 1
 *         socialSecurity:
 *           type: string
 *           maxLength: 9
 *           example: "123456789"
 *         startDate:
 *           type: string
 *           format: date-time
 *           example: "2020-01-01T00:00:00Z"
 *         state:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *           example: "CA"
 *         statusId:
 *           type: integer
 *           example: 1
 *         telephone:
 *           type: string
 *           maxLength: 15
 *           example: "555-123-4567"
 *         zipcode:
 *           type: string
 *           maxLength: 9
 *           example: "90210"
 *         userPermitId:
 *           type: integer
 *           example: 1
 *         roleDescription:
 *           type: string
 *           example: "Administrator"
 *         statusDescription:
 *           type: string
 *           example: "Active"
 *         userPermitAccessConfiguration:
 *           type: boolean
 *           example: true
 *         userPermitAccessNews:
 *           type: boolean
 *           example: false
 *         lastUpdatedByName:
 *           type: string
 *           example: "Admin User"
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     BodyUserCreateUpdate:
 *       type: object
 *       required:
 *         - name
 *         - email
 *         - password
 *         - birthday
 *         - roleId
 *         - socialSecurity
 *         - startDate
 *         - statusId
 *         - telephone
 *         - zipcode
 *         - userPermitId
 *       properties:
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           example: "john@example.com"
 *         password:
 *           type: string
 *           maxLength: 100
 *           example: "securePassword"
 *         address:
 *           type: string
 *           maxLength: 250
 *           nullable: true
 *           example: "123 Main St"
 *         birthday:
 *           type: string
 *           format: date-time
 *           example: "1990-01-01T00:00:00Z"
 *         city:
 *           type: string
 *           maxLength: 35
 *           nullable: true
 *           example: "Anytown"
 *         isAdmin:
 *           type: boolean
 *           example: false
 *         picture:
 *           type: string
 *           nullable: true
 *           example: "url/to/picture"
 *         document:
 *           type: string
 *           nullable: true
 *           example: "123456789"
 *         roleId:
 *           type: integer
 *           example: 1
 *         socialSecurity:
 *           type: string
 *           maxLength: 9
 *           example: "123456789"
 *         startDate:
 *           type: string
 *           format: date-time
 *           example: "2020-01-01T00:00:00Z"
 *         state:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *           example: "CA"
 *         statusId:
 *           type: integer
 *           example: 1
 *         telephone:
 *           type: string
 *           maxLength: 15
 *           example: "555-123-4567"
 *         zipcode:
 *           type: string
 *           maxLength: 9
 *           example: "90210"
 *         userPermitId:
 *           type: integer
 *           example: 1
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     ResponseUserCreateUpdate:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           example: 1
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: "John Doe"
 *         email:
 *           type: string
 *           format: email
 *           example: "john@example.com"
 *         address:
 *           type: string
 *           maxLength: 250
 *           nullable: true
 *           example: "123 Main St"
 *         birthday:
 *           type: string
 *           format: date-time
 *           example: "1990-01-01T00:00:00Z"
 *         city:
 *           type: string
 *           maxLength: 35
 *           nullable: true
 *           example: "Anytown"
 *         isAdmin:
 *           type: boolean
 *           example: false
 *         picture:
 *           type: string
 *           nullable: true
 *           example: "url/to/picture"
 *         document:
 *           type: string
 *           nullable: true
 *           example: "123456789"
 *         lastUpdatedBy:
 *           type: integer
 *           example: 1
 *         lastUpdatedOn:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           example: "2025-05-12T00:00:00Z"
 *         roleId:
 *           type: integer
 *           example: 1
 *         socialSecurity:
 *           type: string
 *           maxLength: 9
 *           example: "123456789"
 *         startDate:
 *           type: string
 *           format: date-time
 *           example: "2020-01-01T00:00:00Z"
 *         state:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *           example: "CA"
 *         statusId:
 *           type: integer
 *           example: 1
 *         telephone:
 *           type: string
 *           maxLength: 15
 *           example: "555-123-4567"
 *         zipcode:
 *           type: string
 *           maxLength: 9
 *           example: "90210"
 *         userPermitId:
 *           type: integer
 *           example: 1
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     Permission:
 *       type: object
 *       properties:
 *         id: { type: integer, example: 1 }
 *         employeeId: { type: integer, example: 1 }
 *         employee:
 *           $ref: '#/components/schemas/Employee'
 *         type: { type: string, enum: [SICK, PERSONAL, MATERNITY, PATERNITY, OTHER], example: SICK }
 *         status: { type: string, enum: [PENDING, APPROVED, REJECTED, CANCELLED], example: PENDING }
 *         startDate: { type: string, format: date-time, example: "2024-08-01T00:00:00Z" }
 *         endDate: { type: string, format: date-time, example: "2024-08-15T00:00:00Z" }
 */
