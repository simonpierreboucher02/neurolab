import { buildPrompt } from './prompt';

export interface GeneratedCommand {
  command: string;
  explanation?: string[];
}

export interface AIConfig {
  provider: string;
  model: string;
  apiKey?: string;
}

/**
 * Parse AI response into structured commands and explanations
 */
export function parseAIResponse(response: string): GeneratedCommand[] {
  const lines = response.trim().split('\n');
  const commands: GeneratedCommand[] = [];
  let currentCommand: GeneratedCommand | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('neurolab ')) {
      if (currentCommand) {
        commands.push(currentCommand);
      }
      currentCommand = { command: trimmed };
    } else if (trimmed.startsWith('# ') && currentCommand) {
      if (!currentCommand.explanation) {
        currentCommand.explanation = [];
      }
      currentCommand.explanation.push(trimmed.slice(2));
    } else if (trimmed.startsWith('```') || trimmed.startsWith('$')) {
      // Skip code fences and shell prompts
      continue;
    } else if (currentCommand && !currentCommand.explanation) {
      // Could be a continuation of the command (line-wrapped)
      if (trimmed.startsWith('--')) {
        currentCommand.command += ' ' + trimmed;
      }
    }
  }

  if (currentCommand) {
    commands.push(currentCommand);
  }

  return commands;
}

/**
 * Validate that generated commands look correct
 */
export function validateGeneratedCommands(commands: GeneratedCommand[]): {
  valid: GeneratedCommand[];
  invalid: string[];
} {
  const valid: GeneratedCommand[] = [];
  const invalid: string[] = [];

  const validSubcommands = [
    'train', 'inspect', 'eval', 'predict', 'compare',
    'show', 'runs', 'plot', 'models', 'init', 'config',
    'doctor', 'version', 'ask',
  ];

  for (const cmd of commands) {
    const parts = cmd.command.split(/\s+/);
    if (parts[0] !== 'neurolab' || !parts[1] || !validSubcommands.includes(parts[1])) {
      invalid.push(cmd.command);
    } else {
      valid.push(cmd);
    }
  }

  return { valid, invalid };
}

/**
 * Generate commands using a local rule-based fallback
 * This works without any API key — it's a deterministic command builder
 */
export function generateCommandsLocally(userMessage: string): GeneratedCommand[] {
  const msg = userMessage.toLowerCase();
  const commands: GeneratedCommand[] = [];

  // Detect task type
  let task: string = 'regression';
  if (msg.includes('classif') || msg.includes('binary') || msg.includes('categoriz')) {
    task = 'classification';
  } else if (msg.includes('forecast') || msg.includes('time series') || msg.includes('timeseries') || msg.includes('temporal') || msg.includes('sequential')) {
    task = 'timeseries_forecasting';
  }

  // Detect model
  let model = 'mlp';
  if (msg.includes('transformer') || msg.includes('attention')) {
    model = 'transformer';
  } else if (msg.includes('lstm')) {
    model = 'lstm';
  } else if (msg.includes('gru')) {
    model = 'gru';
  } else if (msg.includes('rnn') || msg.includes('recurrent')) {
    model = 'rnn';
  } else if (msg.includes('cnn') || msg.includes('convolut')) {
    model = 'cnn';
  } else if (task === 'timeseries_forecasting') {
    model = 'lstm'; // default for timeseries
  }

  // Extract data file
  const fileMatch = msg.match(/(?:on|from|using|with)\s+(\S+\.(?:csv|json))/i);
  const dataFile = fileMatch ? fileMatch[1] : 'data.csv';

  // Extract target
  const targetMatch = msg.match(/(?:target|predict|forecast)\s+(\w+)/i);
  const target = targetMatch ? targetMatch[1] : 'target';

  // Extract sequence length
  const seqMatch = msg.match(/(?:seq(?:uence)?[\s-]*(?:len(?:gth)?)?|window)\s*(?:of\s+)?(\d+)/i);
  const seqLen = seqMatch ? parseInt(seqMatch[1]!, 10) : undefined;

  // Extract epochs
  const epochMatch = msg.match(/(\d+)\s*epochs?/i);
  const epochs = epochMatch ? parseInt(epochMatch[1]!, 10) : undefined;

  // Extract learning rate
  const lrMatch = msg.match(/(?:lr|learning[\s-]*rate)\s*(?:of\s+)?([\d.]+(?:e-?\d+)?)/i);
  const lr = lrMatch ? parseFloat(lrMatch[1]!) : undefined;

  // Build command
  let cmd = `neurolab train ${dataFile} --target ${target} --model ${model} --task ${task}`;

  if (task === 'timeseries_forecasting') {
    cmd += ` --split chronological`;
    cmd += ` --seq-len ${seqLen ?? 32}`;
  } else if (seqLen) {
    cmd += ` --seq-len ${seqLen}`;
  }

  if (epochs) cmd += ` --epochs ${epochs}`;
  if (lr) cmd += ` --lr ${lr}`;

  // Detect early stopping mention
  if (msg.includes('early stop')) {
    cmd += ` --early-stopping`;
  }

  // Detect normalization
  if (msg.includes('normaliz')) {
    cmd += ` --normalize`;
  } else if (msg.includes('standardiz')) {
    cmd += ` --standardize`;
  }

  const explanation = [
    `Detected task: ${task}`,
    `Selected model: ${model}`,
    task === 'timeseries_forecasting' ? 'Using chronological split to prevent data leakage' : 'Using random split',
    seqLen ? `Sequence length: ${seqLen}` : undefined,
  ].filter((e): e is string => e !== undefined);

  commands.push({ command: cmd, explanation });

  // Check if user wants comparison
  if (msg.includes('compare') || msg.includes('versus') || msg.includes(' vs ') || msg.includes('and')) {
    const models = [];
    if (msg.includes('mlp')) models.push('mlp');
    if (msg.includes('lstm')) models.push('lstm');
    if (msg.includes('transformer')) models.push('transformer');
    if (msg.includes('gru')) models.push('gru');
    if (msg.includes('rnn')) models.push('rnn');
    if (msg.includes('cnn')) models.push('cnn');

    if (models.length > 1) {
      // Replace single command with multiple training commands
      commands.length = 0;
      for (const m of models) {
        let mcmd = `neurolab train ${dataFile} --target ${target} --model ${m} --task ${task}`;
        if (task === 'timeseries_forecasting') {
          mcmd += ` --split chronological --seq-len ${seqLen ?? 32}`;
        }
        if (epochs) mcmd += ` --epochs ${epochs}`;
        if (lr) mcmd += ` --lr ${lr}`;
        if (msg.includes('early stop')) mcmd += ` --early-stopping`;
        commands.push({ command: mcmd });
      }
      commands.push({
        command: `neurolab compare ${models.map((_, i) => `run_${String(i + 1).padStart(3, '0')}`).join(' ')}`,
        explanation: ['Compare all trained models side by side'],
      });
    }
  }

  return commands;
}

/**
 * Generate commands using API (Anthropic/OpenAI compatible)
 */
export async function generateCommandsWithAPI(
  userMessage: string,
  config: AIConfig,
  explain: boolean
): Promise<GeneratedCommand[]> {
  const prompt = buildPrompt(userMessage, explain);

  if (config.provider === 'anthropic') {
    return generateWithAnthropic(prompt, config);
  } else if (config.provider === 'openai') {
    return generateWithOpenAI(prompt, config);
  }

  // Fallback to local generation
  return generateCommandsLocally(userMessage);
}

async function generateWithAnthropic(prompt: string, config: AIConfig): Promise<GeneratedCommand[]> {
  const apiKey = config.apiKey || process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) {
    throw new Error(
      'Anthropic API key not found. Set ANTHROPIC_API_KEY environment variable or configure in neurolab.config.json.'
    );
  }

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.model || 'claude-opus-4-6',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Anthropic API error (${response.status}): ${body}`);
  }

  const data = await response.json() as { content: Array<{ type: string; text: string }> };
  const text = data.content
    .filter((c: { type: string }) => c.type === 'text')
    .map((c: { text: string }) => c.text)
    .join('\n');

  return parseAIResponse(text);
}

async function generateWithOpenAI(prompt: string, config: AIConfig): Promise<GeneratedCommand[]> {
  const apiKey = config.apiKey || process.env['OPENAI_API_KEY'];
  if (!apiKey) {
    throw new Error(
      'OpenAI API key not found. Set OPENAI_API_KEY environment variable or configure in neurolab.config.json.'
    );
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: config.model || 'gpt-4o',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 1024,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`OpenAI API error (${response.status}): ${body}`);
  }

  const data = await response.json() as {
    choices: Array<{ message: { content: string } }>;
  };
  const text = data.choices[0]?.message?.content ?? '';

  return parseAIResponse(text);
}
