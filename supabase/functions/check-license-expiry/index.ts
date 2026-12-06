// Supabase Deno Edge Function: check-license-expiry
// Daily cron checking CDSCO Form 28-C and Schedule K validity

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

serve(async (_req: Request) => {
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const supabase = createClient(supabaseUrl, supabaseKey)

    const today = new Date().toISOString().split('T')[0]

    // 1. Auto-suspend expired organizations
    const { data: expiredOrgs, error: expErr } = await supabase
      .from('organizations')
      .update({
        verification_status: 'license_expired',
        updated_at: new Date().toISOString(),
      })
      .eq('verification_status', 'verified')
      .lt('license_valid_until', today)
      .select('id, name, form_28c_number, license_valid_until')

    if (expErr) throw expErr

    // 2. Scan milestones: 30, 14, 7, 1 days before expiry
    const milestones = [30, 14, 7, 1]
    const alertedOrgs: Array<{ org_id: string; days_left: number }> = []

    for (const days of milestones) {
      const targetDate = new Date()
      targetDate.setDate(targetDate.getDate() + days)
      const targetIso = targetDate.toISOString().split('T')[0]

      const { data: upcoming } = await supabase
        .from('organizations')
        .select('id, name, public_phone, license_valid_until')
        .eq('verification_status', 'verified')
        .eq('license_valid_until', targetIso)

      for (const org of (upcoming || [])) {
        alertedOrgs.push({ org_id: org.id, days_left: days })

        // Enqueue alert SMS
        await supabase.from('sms_outbox').insert({
          template_key: 'LICENSE_EXPIRY',
          dlt_template_id: '1107168294029104816',
          to_e164: org.public_phone,
          variables: {
            org_name: org.name,
            expiry_date: org.license_valid_until,
            short_link: 'bldsync.in/centre/renew',
          },
          rendered_text: `BloodSync: Form 28-C licence of ${org.name} expires on ${org.license_valid_until}. Renew and upload the new licence at bldsync.in/centre/renew to remain listed as Verified. - BLDSNC`,
          priority: 'urgent',
          provider: 'msg91',
          status: 'sent',
          idempotency_key: `expiry_alert_${org.id}_${days}d`,
        })
      }
    }

    return new Response(JSON.stringify({
      success: true,
      today,
      expired_count: expiredOrgs?.length || 0,
      alerted_count: alertedOrgs.length,
    }), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Error checking license expiry' }), {
      headers: { 'Content-Type': 'application/json' },
      status: 500,
    })
  }
})
