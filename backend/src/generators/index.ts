import { GroqGenerator } from './groqGenerator';
import { TemplateGenerator } from './templateGenerator';
import { GeneratorProviderName, TextGenerator } from './types';

export * from './types';
export { TemplateGenerator } from './templateGenerator';
export { GroqGenerator } from './groqGenerator';

export interface ProviderStatus {
  requested: GeneratorProviderName;
  active: GeneratorProviderName;
  groqKeyConfigured: boolean;
  groqModel: string;
  fallbackActive: boolean;
  message: string;
}

export function getProviderStatus(): ProviderStatus {
  const requestedRaw = (process.env.LLM_PROVIDER || 'template').toLowerCase().trim();
  const requested: GeneratorProviderName = requestedRaw === 'groq' ? 'groq' : 'template';
  const groqKey = process.env.GROQ_API_KEY?.trim() ?? '';
  const groqKeyConfigured =
    groqKey.length > 10 &&
    groqKey !== 'your_groq_api_key_here' &&
    !groqKey.toLowerCase().includes('placeholder');
  const groqModel = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';

  if (requested === 'groq' && groqKeyConfigured) {
    return {
      requested,
      active: 'groq',
      groqKeyConfigured: true,
      groqModel,
      fallbackActive: false,
      message: `Groq LLM active (${groqModel})`,
    };
  }

  if (requested === 'groq' && !groqKeyConfigured) {
    return {
      requested,
      active: 'template',
      groqKeyConfigured: false,
      groqModel,
      fallbackActive: true,
      message: 'LLM_PROVIDER=groq requested, but GROQ_API_KEY is not set yet. Running offline Template Generator fallback.',
    };
  }

  return {
    requested: 'template',
    active: 'template',
    groqKeyConfigured,
    groqModel,
    fallbackActive: false,
    message: groqKeyConfigured
      ? 'Offline Template Generator active (Groq key detected — set LLM_PROVIDER=groq to enable)'
      : 'Offline Template Generator active (add GROQ_API_KEY & set LLM_PROVIDER=groq to enable Groq)',
  };
}

export function createTextGenerator(overrideProvider?: GeneratorProviderName): TextGenerator {
  const requested = overrideProvider ?? ((process.env.LLM_PROVIDER || 'template').toLowerCase() === 'groq' ? 'groq' : 'template');
  if (requested === 'groq') {
    const groq = new GroqGenerator(process.env.GROQ_API_KEY, process.env.GROQ_MODEL);
    if (groq.isConfigured) {
      return groq;
    }
  }
  return new TemplateGenerator();
}
