import { Router } from 'express';
import { verifyToken } from '../middleware/index.js';
import * as sseController from './controller.js';

const router = Router();

/**
 * @openapi
 * /api/v1/sse/ticket:
 *   get:
 *     tags: [SSE]
 *     security:
 *       - bearerAuth: []
 *     summary: "Emite un ticket efímero para abrir el stream SSE"
 *     responses:
 *       200:
 *         description: Ticket emitido
 *       401:
 *         description: Unauthorized
 */
router.get('/ticket', verifyToken, sseController.getSseTicket);

/**
 * @openapi
 * /api/v1/sse/subscribe:
 *   get:
 *     tags: [SSE]
 *     summary: "Abre un stream Server-Sent Events autenticado por ticket"
 *     parameters:
 *       - in: query
 *         name: ticket
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: channels
 *         required: false
 *         schema:
 *           type: string
 *         description: "Lista separada por comas (user:<id>, event:<id>, global)"
 *     responses:
 *       200:
 *         description: Stream text/event-stream
 *       401:
 *         description: Ticket inválido o expirado
 *       503:
 *         description: Límite de conexiones alcanzado
 */
router.get('/subscribe', sseController.subscribe);

export default router;
