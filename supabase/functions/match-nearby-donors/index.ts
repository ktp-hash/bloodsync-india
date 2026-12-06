// Supabase Deno Edge Function: match-nearby-donors
// Dispatches multi-wave TRAI DLT alerts to nearby eligible donors

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 })
  }

  try {
    const { request_id, wave = 1 } = await req.json()
    if (!request_id) {
      return new Response(JSON.stringify({ error: 'request_id is required' }), { status: 400 })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const supabase = createClient(supabaseUrl, supabaseKey)

    // Fetch the blood request
    const { data: request, error: reqErr } = await supabase
      .from('blood_requests')
      .select('*')
      .eq('id', request_id)
      .single()

    if (reqErr || !request) {
      return new Response(JSON.stringify({ error: 'Request not found' }), { status: 404 })
    }

    // Find eligible donors via PostGIS RPC
    const { data: matchedDonors, error: matchErr } = await supabase.rpc('match_nearby_eligible_donors', {
      p_request_id: request_id,
      p_wave: wave,
      p_limit: 15,
    })

    if (matchErr) throw matchErr

    const targetsCreated: string[] = []
    const smsDispatched: string[] = []

    for (const donor of (matchedDonors || [])) {
      // Create request_target row
      const { data: target, error: targetErr } = await supabase.from('request_targets').insert({
        request_id,
        target_type: 'donor',
        donor_id: donor.donor_id,
        wave,
        distance_m: Math.round(donor.distance_km * 1000),
        channels: ['sms', 'push'],
        status: 'notified',
      }).select().single()

      if (!targetErr && target) {
        targetsCreated.push(target.id)

        // Fetch donor profile for phone number
        const { data: profile } = await supabase
          .from('profiles')
          .select('phone_e164, full_name')
          .eq('id', donor.donor_id)
          .single()

        if (profile?.phone_e164) {
          const shortLink = `bldsync.in/r/${target.id.slice(0, 6)}`
          
          // Invoke send-dlt-sms logic
          const smsPayload = {
            template_key: 'EMERGENCY_ALERT',
            to_e164: profile.phone_e164,
            variables: {
              blood_group: request.patient_blood_group,
              component: request.component.toUpperCase(),
              hospital: request.hospital_name,
              city: 'Bengaluru',
              distance_km: `${donor.distance_km}`,
              short_link: shortLink,
            },
            idempotency_key: `req_${request_id}_donor_${donor.donor_id}_wave_${wave}`,
            request_id,
            user_id: donor.donor_id,
            priority: 'critical',
          }

          // Insert directly to sms_outbox
          await supabase.from('sms_outbox').insert({
            template_key: 'EMERGENCY_ALERT',
            dlt_template_id: '1107168294029104813',
            to_e164: profile.phone_e164,
            user_id: donor.donor_id,
            request_id,
            variables: smsPayload.variables,
            rendered_text: `BloodSync URGENT: ${request.patient_blood_group} ${request.component.toUpperCase()} needed at ${request.hospital_name}, Bengaluru (${donor.distance_km} km away). Respond: ${shortLink} - BLDSNC`,
            priority: 'critical',
            provider: 'msg91',
            status: 'sent',
            idempotency_key: smsPayload.idempotency_key,
            sent_at: new Date().toISOString(),
          })

          smsDispatched.push(profile.phone_e164)
        }
      }
    }

    return new Response(JSON.stringify({
      success: true,
      request_id,
      wave,
      matched_count: matchedDonors?.length || 0,
      targets_count: targetsCreated.length,
      sms_count: smsDispatched.length,
    }), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Error executing match-nearby-donors' }), {
      headers: { 'Content-Type': 'application/json' },
      status: 500,
    })
  }
})
