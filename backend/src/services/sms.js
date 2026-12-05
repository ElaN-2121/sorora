import { SimSms } from '../models/SimSms.js';

export function isSimFailRequested(headersOrFlag) {
  if (typeof headersOrFlag === 'boolean') {
    return headersOrFlag;
  }
  if (headersOrFlag && typeof headersOrFlag === 'object') {
    const headerVal = headersOrFlag['x-sim-fail'] ?? headersOrFlag['X-Sim-Fail'];
    if (headerVal !== undefined) {
      const normalized = String(headerVal).trim().toLowerCase();
      return normalized !== 'false' && normalized !== '0';
    }
  }
  return process.env.SIM_FAIL === 'true';
}

export class SimulatedSmsProvider {
  async sendSms(to, text, options = {}) {
    const shouldFail = isSimFailRequested(options.simFail ?? options.headers);
    const state = shouldFail ? 'failed' : 'sent';

    await SimSms.create({
      direction: 'outbound',
      to: String(to),
      text: String(text),
      state,
      simulated: true,
    });

    return {
      state,
      simulated: true,
    };
  }
}

let activeProvider = new SimulatedSmsProvider();

export function getSmsProvider() {
  return activeProvider;
}

export function setSmsProvider(provider) {
  activeProvider = provider;
}

export async function sendSms(to, text, options = {}) {
  return activeProvider.sendSms(to, text, options);
}
