import { readBooleanEnv, readEnv } from '@/lib/server/env'

type SendTransactionalEmailInput = {
  to: {
    email: string
    name?: string
  }
  subject: string
  htmlContent: string
  textContent: string
}

function getBrevoConfig() {
  return {
    apiKey: readEnv('BREVO_API_KEY'),
    senderEmail: readEnv('BREVO_SENDER_EMAIL'),
    senderName: readEnv('BREVO_SENDER_NAME') ?? 'Industry',
    sandboxMode: readBooleanEnv('BREVO_SANDBOX_MODE', false),
  }
}

export function isBrevoConfigured() {
  const config = getBrevoConfig()
  return Boolean(config.apiKey && config.senderEmail)
}

export async function sendTransactionalEmail(input: SendTransactionalEmailInput) {
  const config = getBrevoConfig()
  if (!config.apiKey || !config.senderEmail) {
    throw new Error('Brevo email delivery is not configured')
  }

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': config.apiKey,
      ...(config.sandboxMode ? { 'x-sib-sandbox': 'drop' } : {}),
    },
    body: JSON.stringify({
      sender: {
        email: config.senderEmail,
        name: config.senderName,
      },
      to: [
        {
          email: input.to.email,
          ...(input.to.name ? { name: input.to.name } : {}),
        },
      ],
      subject: input.subject,
      htmlContent: input.htmlContent,
      textContent: input.textContent,
    }),
    cache: 'no-store',
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => '')
    throw new Error(`Brevo send failed (${response.status}): ${errorText.slice(0, 240)}`)
  }
}
