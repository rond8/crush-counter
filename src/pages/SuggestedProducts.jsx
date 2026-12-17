import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../supabaseClient'

function ArrowIcon() {
  return <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
}

export default function SuggestedProducts() {
  const { profile, user } = useAuth()
  const [products, setProducts] = useState([])
  const [productTitle, setProductTitle] = useState('')
  const [productDescription, setProductDescription] = useState('')
  const [productImage, setProductImage] = useState('')
  const [productLink, setProductLink] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const loadProducts = useCallback(async () => {
    setLoading(true)
    const { data, error: queryError } = await supabase
      .from('suggested_products')
      .select('id, title, description, image_url, affiliate_url, created_at')
      .order('created_at', { ascending: false })
    if (queryError) setError('Could not load suggested products. Apply the suggested products Supabase migration and try again.')
    else setProducts(data || [])
    setLoading(false)
  }, [])

  useEffect(() => { loadProducts() }, [loadProducts])

  const addProduct = async (event) => {
    event.preventDefault()
    setError('')
    try {
      const affiliateUrl = new URL(productLink.trim())
      const imageUrl = productImage.trim() ? new URL(productImage.trim()) : null
      if (affiliateUrl.protocol !== 'https:' || (imageUrl && imageUrl.protocol !== 'https:')) throw new Error('Use HTTPS links for the product and image.')
      if (!user?.id) throw new Error('Sign in again before adding a product.')
      setSaving(true)
      const { error: insertError } = await supabase.from('suggested_products').insert({
        title: productTitle.trim(),
        description: productDescription.trim() || null,
        image_url: imageUrl?.href || null,
        affiliate_url: affiliateUrl.href,
        created_by: user.id,
      })
      if (insertError) throw insertError
      setProductTitle('')
      setProductDescription('')
      setProductImage('')
      setProductLink('')
      await loadProducts()
    } catch (saveError) {
      setError(saveError.message || 'Could not add this product.')
    } finally {
      setSaving(false)
    }
  }

  const removeProduct = async (productId) => {
    if (!window.confirm('Remove this suggested product?')) return
    const { error: deleteError } = await supabase.from('suggested_products').delete().eq('id', productId)
    if (deleteError) setError('Could not remove this product.')
    else setProducts((current) => current.filter((product) => product.id !== productId))
  }

  return (
    <main className="mx-auto max-w-6xl space-y-7 px-4 py-8 pb-32 sm:px-6">
      <header>
        <Link to="/more" className="text-xs font-bold text-amber-200 hover:underline">← More</Link>
        <p className="mt-4 text-[10px] font-black uppercase tracking-[.24em] text-amber-300">Community picks</p>
        <h1 className="mt-1 text-3xl font-black text-ink sm:text-4xl">Suggested sulit products</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">Useful finds handpicked by the Crush Counter team. Some links may be affiliate links and can support the app at no extra cost to you.</p>
      </header>

      {profile?.is_admin && (
        <form onSubmit={addProduct} className="grid gap-3 rounded-3xl border border-amber-300/20 bg-midnight-surface p-5 sm:grid-cols-2 sm:p-6">
          <div className="sm:col-span-2"><h2 className="text-lg font-black text-ink">Add a product</h2><p className="mt-1 text-xs text-muted">Publish your affiliate link for everyone to browse.</p></div>
          <label className="text-xs font-bold text-muted">Product name
            <input required maxLength={120} value={productTitle} onChange={(event) => setProductTitle(event.target.value)} placeholder="e.g. Desk lamp" className="mt-1.5 w-full rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none focus:border-amber-300/60" />
          </label>
          <label className="text-xs font-bold text-muted">Affiliate product URL
            <input required type="url" value={productLink} onChange={(event) => setProductLink(event.target.value)} placeholder="https://..." className="mt-1.5 w-full rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none focus:border-amber-300/60" />
          </label>
          <label className="text-xs font-bold text-muted">Short description
            <input maxLength={240} value={productDescription} onChange={(event) => setProductDescription(event.target.value)} placeholder="Why you recommend it" className="mt-1.5 w-full rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none focus:border-amber-300/60" />
          </label>
          <label className="text-xs font-bold text-muted">Image URL (optional)
            <input type="url" value={productImage} onChange={(event) => setProductImage(event.target.value)} placeholder="https://..." className="mt-1.5 w-full rounded-xl border border-midnight-border bg-midnight px-3 py-2.5 text-sm text-ink outline-none focus:border-amber-300/60" />
          </label>
          <div className="sm:col-span-2"><button type="submit" disabled={saving || !productTitle.trim() || !productLink.trim()} className="rounded-full bg-amber-300 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-200 disabled:opacity-50">{saving ? 'Saving…' : 'Publish product'}</button></div>
        </form>
      )}

      {error && <p role="status" className="rounded-xl border border-heart-red/20 bg-heart-red/5 p-3 text-sm text-heart-red">{error}</p>}
      {loading ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3].map((item) => <div key={item} className="h-36 animate-pulse rounded-2xl bg-white/5" />)}</div> : products.length ? (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Suggested affiliate products">
          {products.map((product) => <article key={product.id} className="flex min-w-0 gap-4 rounded-2xl border border-midnight-border bg-midnight-surface p-4 transition hover:border-amber-300/30">
            {product.image_url ? <img src={product.image_url} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none' }} className="h-24 w-24 shrink-0 rounded-xl bg-white/5 object-cover" /> : <div className="grid h-24 w-24 shrink-0 place-items-center rounded-xl bg-amber-300/10 text-3xl text-amber-200" aria-hidden="true">✦</div>}
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-black text-ink">{product.title}</h2>
              {product.description && <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted">{product.description}</p>}
              <a href={product.affiliate_url} target="_blank" rel="sponsored nofollow noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-black text-amber-200 hover:underline">See product <ArrowIcon /></a>
            </div>
            {profile?.is_admin && <button type="button" onClick={() => removeProduct(product.id)} aria-label={`Remove ${product.title}`} className="self-start rounded-lg px-2 py-1 text-lg leading-none text-muted hover:bg-heart-red/10 hover:text-heart-red">×</button>}
          </article>)}
        </section>
      ) : !error && <p className="rounded-2xl border border-dashed border-midnight-border px-4 py-12 text-center text-sm text-muted">No products have been suggested yet. Check back soon.</p>}
    </main>
  )
}
