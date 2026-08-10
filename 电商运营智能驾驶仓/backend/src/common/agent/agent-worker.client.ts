import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AGENT_INTERNAL_HEADER } from '../constants/internal-auth';

export type AgentEndpoint =
  | 'diagnose'
  | 'optimize'
  | 'assistant'
  | 'content'
  | 'collaborate'
  | 'provider-probe'
  | 'external-chat';

@Injectable()
export class AgentWorkerClient {
  constructor(private readonly config: ConfigService) {}

  async invoke(endpoint: AgentEndpoint, body: Record<string, unknown>): Promise<unknown> {
    const base = this.config.get<string>('AGENT_WORKER_BASE_URL', 'http://localhost:8000');
    const token = this.config.get<string>('AGENT_WORKER_TOKEN', '');
    const response = await fetch(`${base.replace(/\/$/, '')}/v1/${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [AGENT_INTERNAL_HEADER]: token,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Agent Worker ${endpoint} failed: ${response.status} ${text}`);
    }
    return response.json();
  }
}
