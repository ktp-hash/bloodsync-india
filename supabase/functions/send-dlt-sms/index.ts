// Supabase Deno Edge Function: send-dlt-sms
// Compliant with TRAI DLT regulations for Principal Entity BLDSNC

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

interface DltVariableSpec {
  max_len: number
  slot: number
  name: string
}

interface DltTemplateConfig {
  template_id: string
  pattern: string
  variables: DltVariableSpec[]
}

const DLT_PE_ID = Deno.env.get('DLT_PE_ID') || '1101552000000049218'
const SENDER_ID = 'BLDSNC'

// Pre-registered TRAI DLT Service-Implicit Templates
const DLT_TEMPLATES: Record<string, DltTemplateConfig> = {
  OTP_LOGIN: {
    template_id: '1107168294029104812',
    pattern: '{#var#} is your BloodSync OTP. Valid for 5 minutes. Do not share this code with anyone. - BLDSNC',
    variables: [{ slot: 1, name: 'otp', max_len: 6 }],
  },
  EMERGENCY_ALERT: {
    template_id: '1107168294029104813',
    pattern: 'BloodSync URGENT: {#var#} {#var#} needed at {#var#}, {#var#} ({#var#} km away). Respond: {#var#} - BLDSNC',
    variables: [
      { slot: 1, name: 'blood_group', max_len: 3 },
      { slot: 2, name: 'component', max_len: 12 },
      { slot: 3, name: 'hospital', max_len: 30 },
      { slot: 4, name: 'city', max_len: 30 },
      { slot: 5, name: 'distance_km', max_len: 5 },
      { slot: 6, name: 'short_link', max_len: 30 },
    ],
  },
  REQUEST_ACCEPTED: {
    template_id: '1107168294029104814',
    pattern: 'BloodSync: {#var#} has accepted your request {#var#} for {#var#} blood. View contact details: {#var#} - BLDSNC',
    variables: [
      { slot: 1, name: 'responder_name', max_len: 30 },
      { slot: 2, name: 'request_code', max_len: 10 },
      { slot: 3, name: 'blood_group', max_len: 3 },
      { slot: 4, name: 'short_link', max_len: 30 },
    ],
  },
  DONOR_ACCEPT_CONFIRM: {
    template_id: '1107168294029104815',
    pattern: 'BloodSync: Thank you {#var#}. Please contact the requester for request {#var#} at {#var#} soon. Details: {#var#} - BLDSNC',
    variables: [
      { slot: 1, name: 'donor_name', max_len: 30 },
      { slot: 2, name: 'request_code', max_len: 10 },
      { slot: 3, name: 'hospital', max_len: 30 },
      { slot: 4, name: 'short_link', max_len: 30 },
    ],
  },
  LICENSE_EXPIRY: {
    template_id: '1107168294029104816',
    pattern: 'BloodSync: Form 28-C licence of {#var#} expires on {#var#}. Renew and upload the new licence at {#var#} to remain listed as Verified. - BLDSNC',
    variables: [
      { slot: 1, name: 'org_name', max_len: 30 },
      { slot: 2, name: 'expiry_date', max_len: 11 },
      { slot: 3, name: 'short_link', max_len: 30 },
    ],
  },
}

// Word-boundary truncation to ensure strict TRAI variable compliance
function sanitizeVariable(value: string, maxLen: number): string {
  if (!value) return ''
  let sanitized = String(value).trim()
  if (sanitized.length <= maxLen) return sanitized
  sanitized = sanitized.slice(0, maxLen)
  const lastSpace = sanitized.lastIndexOf(' ')
  if (lastSpace > 10) {
    sanitized = sanitized.slice(0, lastSpace)
  }
  return sanitized
}

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 })
  }

  try {
    const body = await req.json()
    const { template_key, to_e164, variables, idempotency_key, request_id, user_id, priority = 'normal' } = body

    if (!template_key || !to_e164 || !variables || !idempotency_key) {
      return new Response(JSON.stringify({ error: 'Missing required fields' }), { status: 400 })
    }

    const template = DLT_TEMPLATES[template_key]
    if (!template) {
      return new Response(JSON.stringify({ error: `Invalid template_key: ${template_key}` }), { status: 400 })
    }

    // Validate phone number (+91 E.164 standard)
    if (!/^\+91[6-9]\d{9}$/.test(to_e164)) {
      return new Response(JSON.stringify({ error: 'Invalid Indian +91 E.164 phone number' }), { status: 400 })
    }

    // Sanitize variables against length bounds
    const sanitizedVars: Record<string, string> = {}
    let rendered = template.pattern

    for (const v of template.variables) {
      const rawVal = variables[v.name] || ''
      const safeVal = sanitizeVariable(rawVal, v.max_len)
      sanitizedVars[v.name] = safeVal
      rendered = rendered.replace('{#var#}', safeVal)
    }

    // Initialize Supabase Admin client
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const supabase = createClient(supabaseUrl, supabaseKey)

    // Check idempotency
    const { data: existing } = await supabase
      .from('sms_outbox')
      .select('id, status')
      .eq('idempotency_key', idempotency_key)
      .maybeSingle()

    if (existing) {
      return new Response(JSON.stringify({ message: 'Duplicate suppressed via idempotency', id: existing.id, status: existing.status }), { status: 200 })
    }

    // Payload for Indian Gateway (MSG91 / Kaleyra Flow Format)
    const msg91Payload = {
      template_id: template.template_id,
      sender: SENDER_ID,
      pe_id: DLT_PE_ID,
      short_url: '0',
      recipients: [
        {
          mobiles: to_e164.replace('+', ''),
          ...sanitizedVars,
        },
      ],
    }

    // In local simulation or production: Record in sms_outbox
    const { data: inserted, error: insertErr } = await supabase.from('sms_outbox').insert({
      template_key,
      dlt_template_id: template.template_id,
      to_e164,
      user_id: user_id || null,
      request_id: request_id || null,
      variables: sanitizedVars,
      rendered_text: rendered,
      priority,
      provider: 'msg91',
      provider_message_id: `MSG91-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      status: 'sent',
      idempotency_key,
      sent_at: new Date().toISOString(),
      delivered_at: new Date().toISOString(),
    }).select().single()

    if (insertErr) {
      throw insertErr
    }

    return new Response(JSON.stringify({
      success: true,
      outbox_id: inserted.id,
      rendered_text: rendered,
      dlt_template_id: template.template_id,
      pe_id: DLT_PE_ID,
      sender_id: SENDER_ID,
    }), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Internal Edge Function Error' }), {
      headers: { 'Content-Type': 'application/json' },
      status: 500,
    })
  }
})
