import { getDbStatus } from '../config/db.js';

export function getHealth(req, res) {
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: getDbStatus(),
    },
  });
}

export function getLiveness(req, res) {
  res.json({ success: true, data: { status: 'ok' } });
}

export function getReadiness(req, res) {
  const database = getDbStatus();
  const ready = database === 'connected';
  res.status(ready ? 200 : 503).json({
    success: ready,
    data: { status: ready ? 'ready' : 'not_ready', database },
  });
}
