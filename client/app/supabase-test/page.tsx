export default async function SupabaseTestPage() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseKey) {
    return (
      <main style={{ padding: 40 }}>
        <h1>Supabase test failed</h1>
        <p>Missing Supabase environment variables.</p>
      </main>
    )
  }

  const response = await fetch(`${supabaseUrl}/rest/v1/`, {
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
    },
    cache: 'no-store',
  })

  return (
    <main style={{ padding: 40, fontFamily: 'Arial, sans-serif' }}>
      <h1>Supabase connection test</h1>
      <p>Supabase URL: {supabaseUrl}</p>
      <p>Status: {response.status}</p>
      <p>
        {response.ok
          ? 'Supabase is reachable from the Next.js app.'
          : 'Supabase responded, but something may be wrong with the key or setup.'}
      </p>
    </main>
  )
}
