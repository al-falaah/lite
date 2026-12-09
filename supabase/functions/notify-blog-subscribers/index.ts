// @ts-nocheck — Deno edge function (URL imports + Deno global are valid)
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { renderEmail, esc, p, button, a as link } from '../_shared/layout.ts'

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

interface BlogPost {
  id: string
  title: string
  slug: string
  excerpt: string
  author_name: string
  published_at: string
  featured_image?: string
}

interface Subscriber {
  id: string
  email: string
  full_name?: string
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { post_id } = await req.json()

    if (!post_id) {
      return new Response(
        JSON.stringify({ error: 'post_id is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Initialize Supabase client with service role
    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!)

    // Claim the post: subscribers hear about each post once, however many
    // times this is called.
    const { data: post, error: postError } = await supabase
      .from('blog_posts')
      .update({ subscribers_notified_at: new Date().toISOString() })
      .eq('id', post_id)
      .eq('status', 'published')
      .is('subscribers_notified_at', null)
      .select('*')
      .maybeSingle<BlogPost>()

    if (postError || !post) {
      console.error('Error fetching post:', postError)
      return new Response(
        JSON.stringify({ error: 'Blog post not found, not published, or subscribers already told' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Fetch all active subscribers
    const { data: subscribers, error: subsError } = await supabase
      .from('blog_subscribers')
      .select('id, email, full_name')
      .eq('is_active', true)

    if (subsError) {
      console.error('Error fetching subscribers:', subsError)
      return new Response(
        JSON.stringify({ error: 'Failed to fetch subscribers' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!subscribers || subscribers.length === 0) {
      return new Response(
        JSON.stringify({ message: 'No active subscribers to notify' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Prepare email data
    const siteUrl = 'https://www.tftmadrasah.nz'
    const postUrl = `${siteUrl}/blog/${post.slug}`
    const unsubscribeBaseUrl = `${siteUrl}/unsubscribe`

    // Helper function to send a single email
    const sendEmail = async (subscriber: Subscriber) => {
      const unsubscribeUrl = `${unsubscribeBaseUrl}?email=${encodeURIComponent(subscriber.email)}`

      const published = new Date(post.published_at).toLocaleDateString('en-NZ', { year: 'numeric', month: 'long', day: 'numeric' })
      const emailHtml = renderEmail({
        preheader: post.excerpt || post.title,
        heading: esc(post.title),
        body: [
          p(`${esc(post.author_name)} · ${published}`, { muted: true, small: true }),
          post.featured_image
            ? `<a href="${postUrl}"><img src="${esc(post.featured_image)}" alt="" width="504" style="display:block;width:100%;max-width:504px;height:auto;border:0;border-radius:8px;margin:0 0 20px;"></a>`
            : '',
          post.excerpt ? p(esc(post.excerpt)) : '',
          button('Read the article', postUrl),
        ].join(''),
        footerNote: `You subscribed to articles from The FastTrack Madrasah. ${link('Unsubscribe', unsubscribeUrl)}`,
      })

      const emailText = `
The FastTrack Madrasah: new article

${post.title}

${post.excerpt || ''}

Read the full article: ${postUrl}

Author: ${post.author_name}
Published: ${new Date(post.published_at).toLocaleDateString('en-NZ')}

---
You're receiving this email because you subscribed to The FastTrack Madrasah blog updates.
Unsubscribe: ${unsubscribeUrl}
`

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: 'The FastTrack Madrasah <blog@tftmadrasah.nz>',
          to: [subscriber.email],
          subject: post.title,
          html: emailHtml,
          text: emailText,
        }),
      })

      if (!res.ok) {
        const error = await res.text()
        console.error(`Failed to send email to ${subscriber.email}:`, error)
        throw new Error(`Failed to send email: ${error}`)
      }

      return await res.json()
    }

    // Helper function to delay execution
    const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

    // Send emails with rate limiting (max 10 per second = 100ms delay)
    const results: PromiseSettledResult<any>[] = []

    console.log(`Starting to send emails to ${subscribers.length} subscribers with rate limiting...`)

    for (let i = 0; i < subscribers.length; i++) {
      const subscriber = subscribers[i]

      try {
        console.log(`Sending email ${i + 1}/${subscribers.length} to ${subscriber.email}`)
        const result = await sendEmail(subscriber)
        results.push({ status: 'fulfilled', value: result })
        console.log(`✅ Email ${i + 1}/${subscribers.length} sent successfully`)
      } catch (error) {
        console.error(`❌ Email ${i + 1}/${subscribers.length} failed:`, error)
        results.push({ status: 'rejected', reason: error })
      }

      // Add 100ms delay between emails (except after the last one)
      if (i < subscribers.length - 1) {
        await delay(100)
      }
    }

    console.log(`Finished sending all emails`)

    const successCount = results.filter(r => r.status === 'fulfilled').length
    const failCount = results.filter(r => r.status === 'rejected').length

    // Log detailed failure information
    const failures = results
      .map((result, index) => {
        if (result.status === 'rejected') {
          return {
            email: subscribers[index].email,
            error: result.reason?.message || String(result.reason)
          }
        }
        return null
      })
      .filter(Boolean)

    console.log(`Emails sent: ${successCount} successful, ${failCount} failed`)
    if (failures.length > 0) {
      console.error('Failed email details:', JSON.stringify(failures, null, 2))
    }

    return new Response(
      JSON.stringify({
        message: `Notification emails sent to ${successCount} subscribers`,
        total: subscribers.length,
        successful: successCount,
        failed: failCount,
        failures: failures.length > 0 ? failures : undefined
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error('Error in notify-blog-subscribers function:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
