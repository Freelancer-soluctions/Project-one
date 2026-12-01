export const roles = {
  admin: 'admin',
  user: 'user',
  manager: 'manager',
} as const;

export type RoleName = (typeof roles)[keyof typeof roles];

export const USER_STATUS_CODE = {
  ACTIVE: 'C01',
} as const;

export const ROLESCODES = {
  ADMIN: 'C01',
  USER: 'C02',
  MANAGER: 'C03',
} as const;

export type RoleCode = (typeof ROLESCODES)[keyof typeof ROLESCODES];

export const ENVIROMENTS = {
  DEVELOMENT: 'dev',
  QA: 'qa',
  PRODUCTION: 'production',
} as const;

export type Environment = (typeof ENVIROMENTS)[keyof typeof ENVIROMENTS];

export const HTTPCodes = [
  { status: '200', message: 'OK' },
  { status: '201', message: 'Created' },
  { status: '202', message: 'Accepted' },
  { status: '203', message: 'Non-Authoritative Information' },
  { status: '204', message: 'No Content' },
  { status: '205', message: 'Reset Content' },
  { status: '206', message: 'Partial Content' },
  { status: '207', message: 'Multi-Status' },
  { status: '208', message: 'Already Reported (WebDAV)' },
  { status: '226', message: 'IM Used' },
  { status: '300', message: 'Multiple Choices' },
  { status: '301', message: 'Moved Permanently' },
  { status: '302', message: 'Found' },
  { status: '303', message: 'See Other' },
  { status: '304', message: 'Not Modified' },
  { status: '305', message: 'Use Proxy' },
  { status: '307', message: 'Temporary Redirect' },
  { status: '308', message: 'Permanent Redirect' },
  { status: '400', message: 'Bad Request' },
  { status: '401', message: 'Unauthorized' },
  { status: '402', message: 'Payment Required' },
  { status: '403', message: 'Forbidden' },
  { status: '404', message: 'Not Found' },
  { status: '405', message: 'Method Not Allowed' },
  { status: '406', message: 'Not Acceptable' },
  { status: '407', message: 'Proxy Authentication Required' },
  { status: '408', message: 'Request Timeout' },
  { status: '409', message: 'Conflict' },
  { status: '410', message: 'Gone' },
  { status: '411', message: 'Length Required' },
  { status: '412', message: 'Precondition Failed' },
  { status: '413', message: 'Request Entity Too Large' },
  { status: '414', message: 'Request-URI Too Long' },
  { status: '415', message: 'Unsupported Media Type' },
  { status: '416', message: 'Requested Range Not Satisfiable' },
  { status: '417', message: 'Expectation Failed' },
  { status: '418', message: "I'm a teapot" },
  { status: '420', message: 'Enhance Your Calm' },
  { status: '421', message: 'Misdirected Request' },
  { status: '422', message: 'Unprocessable Entity' },
  { status: '423', message: 'Locked' },
  { status: '424', message: 'Failed Dependency' },
  { status: '425', message: 'Too Early' },
  { status: '426', message: 'Upgrade Required' },
  { status: '428', message: 'Precondition Required' },
  { status: '429', message: 'Too Many Requests' },
  { status: '431', message: 'Request Header Fields Too Large' },
  { status: '444', message: 'No Response' },
  { status: '449', message: 'Retry With' },
  { status: '450', message: 'Blocked by Windows Parental Controls' },
  { status: '451', message: 'Unavailable For Legal Reasons' },
  { status: '497', message: 'HTTP Request Sent to HTTPS Port' },
  { status: '498', message: 'Token expired/invalid' },
  { status: '499', message: 'Client Closed Request' },
  { status: '500', message: 'Internal Server Error' },
  { status: '501', message: 'Not Implemented' },
  { status: '502', message: 'Bad Gateway' },
  { status: '503', message: 'Service Unavailable' },
  { status: '504', message: 'Gateway Timeout' },
  { status: '505', message: 'HTTP Version Not Supported' },
  { status: '506', message: 'Variant Also Negotiates' },
  { status: '507', message: 'Insufficient Storage' },
  { status: '508', message: 'Loop Detected' },
  { status: '509', message: 'Bandwidth Limit Exceeded' },
  { status: '510', message: 'Not Extended' },
  { status: '511', message: 'Network Authentication Required' },
  { status: '521', message: 'Web Server is Down' },
  { status: '523', message: 'Origin is Unreachable' },
  { status: '525', message: 'SSL Handshake Failed' },
  { status: '598', message: 'Network read timeout error' },
  { status: '599', message: 'Network connect timeout error' },
] as const;

export const NEWSSTATUSCODE = {
  ACTIVE: 'C01',
  PENDING: 'C02',
  CLOSED: 'C03',
} as const;

export type NewsStatusCode =
  (typeof NEWSSTATUSCODE)[keyof typeof NEWSSTATUSCODE];

export const TABLESNAMES = {
  NEWS: 'news',
  USERS: 'users',
  NOTES: 'notes',
  EVENTS: 'events',
  SETTINGS: 'settings',
  PRODUCTS: 'products',
  PRODUCTATTRIBUTES: 'productAttributes',
  PROVIDERS: 'productProviders',
} as const;

export type TableName = (typeof TABLESNAMES)[keyof typeof TABLESNAMES];

export const PRODUCTSSTATUSCODE = {
  ACTIVE: 'C01',
  INACTIVE: 'C02',
} as const;

export type ProductsStatusCode =
  (typeof PRODUCTSSTATUSCODE)[keyof typeof PRODUCTSSTATUSCODE];

export const PERMISSIONCODES = {
  canViewNews: 'canViewNews',
  canCreateNews: 'canCreateNews',
  canEditNews: 'canEditNews',
  canDeleteNews: 'canDeleteNews',

  // canViewSettings: 'canViewSettings',
  // canEditSettings: 'canEditSettings',

  canCreateCategory: 'canCreateCategory',
  canEditCategory: 'canEditCategory',
  canViewCategory: 'canViewCategory',
  canDeleteCategory: 'canDeleteCategory',

  canCreateEvents: 'canCreateEvents',
  canEditEvents: 'canEditEvents',
  canViewEvents: 'canViewEvents',
  canDeleteEvents: 'canDeleteEvents',

  // Event RSVP permissions
  canRegisterForEvent: 'canRegisterForEvent',
  canCancelRegistration: 'canCancelRegistration',
  canViewAttendees: 'canViewAttendees',
  canManageAttendees: 'canManageAttendees',
  canViewAttendeeDetail: 'canViewAttendeeDetail',

  canCreateProduct: 'canCreateProduct',
  canEditProduct: 'canEditProduct',
  canDeleteProduct: 'canDeleteProduct',
  canViewProduct: 'canViewProduct',
  canCreateProvider: 'canCreateProvider',
  canEditProvider: 'canEditProvider',
  canDeleteProvider: 'canDeleteProvider',
  canViewProvider: 'canViewProvider',
  canCreateWarehouse: 'canCreateWarehouse',
  canEditWarehouse: 'canEditWarehouse',
  canViewWarehouse: 'canViewWarehouse',
  canDeleteWarehouse: 'canDeleteWarehouse',
  canViewStock: 'canViewStock',
  canCreateStock: 'canCreateStock',
  canEditStock: 'canEditStock',
  canDeleteStock: 'canDeletStock',
  canCreateInventory: 'canCreateInventory',
  canEditInventory: 'canEditInventory',
  canViewInventory: 'canViewInventory',
  canDeleteInventory: 'canDeleteInventory',
  canCreateSale: 'canCreateSale',
  canEditSale: 'canEditSale',
  canViewSale: 'canViewSale',
  canDeleteSale: 'canDeleteSale',
  canCreateClient: 'canCreateClient',
  canEditClient: 'canEditClient',
  canViewClient: 'canViewClient',
  canDeleteClient: 'canDeleteClient',
  canCreatePurchase: 'canCreatePurchase',
  canEditPurchase: 'canEditPurchase',
  canViewPurchase: 'canViewPurchase',
  canDeletePurchase: 'canDeletePurchase',
  canCreateEmployee: 'canCreateEmployee',
  canEditEmployee: 'canEditEmployee',
  canViewEmployee: 'canViewEmployee',
  canDeleteEmployee: 'canDeleteEmployee',
  // employee-user-linkage: vincular/desvincular la cuenta de acceso de un empleado.
  canLinkEmployeeUser: 'canLinkEmployeeUser',
  canCreateAttendance: 'canCreateAttendance',
  canViewAttendance: 'canViewAttendance',
  canEditAttendance: 'canEditAttendance',
  canDeleteAttendance: 'canDeleteAttendance',
  canCreatePayroll: 'canCreatePayroll',
  canEditPayroll: 'canEditPayroll',
  canViewPayroll: 'canViewPayroll',
  canDeletePayroll: 'canDeletePayroll',
  canRequestVacation: 'canRequestVacation',
  canViewVacations: 'canViewVacations',
  canEditRequestVacation: 'canEditRequestVacation',
  canApproveVacation: 'canApproveVacation',
  canApprovePermission: 'canApprovePermission',
  canDeleteVacation: 'canDeleteVacation',
  canViewPermission: 'canViewPermission',
  canCreatePermission: 'canCreatePermission',
  canEditPermission: 'canEditPermission',
  canDeletePermission: 'canDeletePermission',
  canViewUser: 'canViewUser',
  canCreateUser: 'canCreateUser',
  canEditUser: 'canEditUser',
  canDeleteUser: 'canDeleteUser',
  canCreateExpense: 'canCreateExpense',
  canEditExpense: 'canEditExpense',
  canViewExpense: 'canViewExpense',
  canDeleteExpense: 'canDeleteExpense',
  canEvaluatePerformance: 'canEvaluatePerformance',
  canViewPerformanceEvaluations: 'canViewPerformanceEvaluations',
  canCreateEvaluatePerformance: 'canCreateEvaluatePerformance',
  canEditEvaluatePerformance: 'canEditEvaluatePerformance',
  canDeleteEvaluationPerformance: 'canDeleteEvaluationPerformance',

  canCreateClientOrder: 'canCreateClientOrder',
  canEditClientOrder: 'canEditClientOrder',
  canViewClientOrder: 'canViewClientOrder',
  canDeleteClientOrder: 'canDeleteClientOrder',
  canCreateProviderOrder: 'canCreateProviderOrder',
  canEditProviderOrder: 'canEditProviderOrder',
  canViewProviderOrder: 'canViewProviderOrder',
  canDeleteProviderOrder: 'canDeleteProviderOrder',

  // canViewDashboard: 'canViewDashboard',

  // { code: 'canViewReports', description: 'Puede ver reportes' }
} as const;

export type PermissionCode =
  (typeof PERMISSIONCODES)[keyof typeof PERMISSIONCODES];
