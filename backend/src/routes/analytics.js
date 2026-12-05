import { Router } from 'express';
import { Alert, Referral, Service } from '../models/index.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();
const MIN_DISPLAY_COUNT = 3;

router.get(
  '/referrals',
  asyncHandler(async (_req, res) => {
    const [referrals, services, alerts] = await Promise.all([
      Referral.find({}),
      Service.find({}),
      Alert.find({ status: { $in: ['sent', 'partial'] } }),
    ]);

    const serviceNames = new Map(services.map((s) => [s._id.toString(), s.name]));

    const totalRequested = referrals.length;
    const totalCompleted = referrals.filter((r) => r.status === 'completed').length;

    const totalAlerts = alerts.length;
    const reachedAlerts = alerts.filter(
      (alert) => (alert.recipients || []).some((recipient) => recipient.state === 'sent')
    ).length;

    const referralsSuppressed = totalRequested < MIN_DISPLAY_COUNT;
    const alertsSuppressed = totalAlerts < MIN_DISPLAY_COUNT;
    const suppressed = referralsSuppressed || alertsSuppressed;

    let byService = [];
    let completionRate = 0;

    if (!referralsSuppressed) {
      const grouped = new Map();
      for (const referral of referrals) {
        const sid = referral.serviceId.toString();
        const current = grouped.get(sid) || {
          serviceId: sid,
          name: serviceNames.get(sid) || 'Sample Service',
          requested: 0,
          completed: 0,
        };
        current.requested += 1;
        if (referral.status === 'completed') {
          current.completed += 1;
        }
        grouped.set(sid, current);
      }
      byService = [...grouped.values()];
      completionRate = Number((totalCompleted / totalRequested).toFixed(4));
    }

    const alertDeliveryRate =
      totalAlerts >= MIN_DISPLAY_COUNT
        ? Number((reachedAlerts / totalAlerts).toFixed(4))
        : 0;

    res.json({
      byService,
      completionRate,
      alertDeliveryRate,
      sample: true,
      suppressed,
    });
  })
);

export default router;
