import { Helmet } from 'react-helmet-async';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../services/supabase';
import { useAuth } from '../context/AuthContext';
import StaffShell from '../components/layout/StaffShell';
import RichTextEditor from '../components/common/TiptapEditor';
import { Segmented, SelectMenu } from '../components/common/Picker';
import { slugify } from '../services/courseItems';

const CATEGORIES = [
  'General', 'Quran & Tafsir', 'Hadith & Sunnah', 'Aqeedah', 'Fiqh', 'Arabic Language',
  'Seerah', 'Akhlaq & Adab', 'Heart Softeners', 'Ramadan & Seasons',
];
const MAX_PINNED = 2;
const INPUT = 'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-wine-600 focus:outline-none';

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const since = (d) => {
  const s = Math.round((Date.now() - d) / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return `${s} s ago`;
  return `${Math.round(s / 60)} min ago`;
};

// ── Posts list ──────────────────────────────────────────────────────────────

function PostList({ onOpen, onNew }) {
  const [posts, setPosts] = useState(null);
  const [subs, setSubs] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('id, title, slug, status, category, is_pinned, views, featured_image, published_at, updated_at, created_at')
      .order('is_pinned', { ascending: false })
      .order('updated_at', { ascending: false });
    if (error) { toast.error('Could not load posts'); setPosts([]); return; }
    setPosts(data || []);
    const { count, error: e2 } = await supabase.from('blog_subscribers').select('id', { count: 'exact', head: true });
    if (!e2) setSubs(count);
  }, []);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => (posts || []).filter((p) =>
    (filter === 'all' || p.status === filter) && (!q.trim() || p.title.toLowerCase().includes(q.trim().toLowerCase()))), [posts, filter, q]);
  const published = (posts || []).filter((p) => p.status === 'published').length;
  const drafts = (posts || []).length - published;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Blog</h1>
          <p className="mt-1 text-sm text-gray-500">
            {posts ? `${published} published · ${drafts} draft${drafts === 1 ? '' : 's'}${subs != null ? ` · ${subs} subscribers` : ''}` : 'Loading…'}
          </p>
        </div>
        <div className="flex gap-2">
          <a href="/blog" target="_blank" rel="noreferrer" className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium hover:bg-gray-50">View blog</a>
          <button onClick={onNew} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800">New post</button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles" className={`${INPUT} w-72 max-w-full`} />
        <Segmented size="sm" value={filter} onChange={setFilter}
          options={[{ value: 'all', label: 'All' }, { value: 'published', label: 'Published' }, { value: 'draft', label: 'Drafts' }]} />
      </div>

      <div className="mt-4 overflow-hidden rounded-lg border border-gray-200 bg-white">
        {posts === null ? <p className="px-5 py-8 text-sm text-gray-500">Loading…</p>
          : shown.length === 0 ? <p className="px-5 py-8 text-sm text-gray-500">No posts.</p> : (
            <table className="w-full text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs font-medium text-gray-500">
                <tr>
                  <th className="px-5 py-2.5">Post</th>
                  <th className="hidden px-3 md:table-cell">Category</th>
                  <th className="px-3">Status</th>
                  <th className="hidden px-3 text-right sm:table-cell">Views</th>
                  <th className="hidden px-5 text-right sm:table-cell">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {shown.map((p) => (
                  <tr key={p.id} onClick={() => onOpen(p.id)} className="cursor-pointer hover:bg-gray-50">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        {p.featured_image
                          ? <img src={p.featured_image} alt="" className="h-10 w-14 shrink-0 rounded object-cover" />
                          : <div className="h-10 w-14 shrink-0 rounded bg-gray-100" />}
                        <div className="min-w-0">
                          <div className="font-medium" dir="auto">{p.title || 'Untitled'}{p.is_pinned && <span className="ml-2 text-xs font-medium text-wine-700">Pinned</span>}</div>
                          <div className="truncate text-xs text-gray-500">/blog/{p.slug}</div>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-3 md:table-cell">{p.category || 'General'}</td>
                    <td className="px-3">
                      {p.status === 'published'
                        ? <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-800">Published</span>
                        : <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">Draft</span>}
                    </td>
                    <td className="hidden px-3 text-right tabular-nums sm:table-cell">{p.status === 'published' ? (p.views || 0).toLocaleString() : <span className="text-gray-400">–</span>}</td>
                    <td className="hidden px-5 text-right text-gray-500 sm:table-cell">{p.status === 'published' ? fmtDate(p.published_at) : `Edited ${fmtDate(p.updated_at)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>
    </>
  );
}

// ── Editor ──────────────────────────────────────────────────────────────────

const EMPTY = { title: '', slug: '', excerpt: '', content: '', featured_image: '', category: 'General', author_name: '', author_bio: '', is_pinned: false, status: 'draft' };
const EDITABLE = ['title', 'slug', 'excerpt', 'content', 'featured_image', 'category', 'author_name', 'author_bio', 'is_pinned'];

function PostEditor({ postId, onBack, onCreated }) {
  const { user, profile } = useAuth();
  const [post, setPost] = useState(null); // saved state
  const [f, setF] = useState(null); // working copy
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [preview, setPreview] = useState(false);
  const [, tick] = useState(0);
  const timer = useRef(null);
  const titleRef = useRef(null);

  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 15000); return () => clearInterval(t); }, []);

  useEffect(() => {
    if (postId && post?.id === postId) return; // just created here; keep the working copy
    if (!postId) {
      const fresh = { ...EMPTY, author_name: profile?.full_name || '' };
      setPost(null); setF(fresh); setSlugTouched(false);
      return;
    }
    supabase.from('blog_posts').select('*').eq('id', postId).maybeSingle().then(({ data, error }) => {
      if (error || !data) { toast.error('Post not found'); onBack(); return; }
      const row = { ...EMPTY, ...Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v ?? EMPTY[k] ?? v])) };
      setPost(row); setF(row); setSlugTouched(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId, profile?.full_name, onBack]);

  // Grow the title box to fit long titles.
  useEffect(() => {
    const el = titleRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }
  }, [f?.title, preview]);

  const dirty = !!f && EDITABLE.some((k) => String((post || EMPTY)[k] ?? '') !== String(f[k] ?? ''));

  const set = (patch) => setF((x) => {
    const n = { ...x, ...patch };
    if ('title' in patch && !slugTouched) n.slug = slugify(patch.title);
    return n;
  });

  const save = useCallback(async ({ status, quiet } = {}) => {
    if (!f) return null;
    if (!f.title.trim()) { if (!quiet) toast.error('Add a title'); return null; }
    const nextStatus = status || f.status || 'draft';
    if (nextStatus === 'published' && !f.content.replace(/<[^>]*>/g, '').trim()) { toast.error('Write the post before publishing'); return null; }
    setSaving(true);
    const row = {
      title: f.title.trim(),
      slug: slugify(f.slug || f.title),
      excerpt: f.excerpt?.trim() || null,
      content: f.content || '',
      featured_image: f.featured_image?.trim() || null,
      category: f.category || 'General',
      author_name: f.author_name?.trim() || 'The FastTrack Madrasah',
      author_bio: f.author_bio?.trim() || null,
      is_pinned: !!f.is_pinned,
      status: nextStatus,
      published_at: nextStatus === 'published' ? (post?.published_at || new Date().toISOString()) : null,
    };
    const res = post?.id
      ? await supabase.from('blog_posts').update(row).eq('id', post.id).select().single()
      : await supabase.from('blog_posts').insert({ ...row, author_id: user?.id }).select().single();
    setSaving(false);
    if (res.error) {
      console.error(res.error);
      if (!quiet) toast.error(res.error.code === '23505' ? 'Another post already uses that link' : 'Could not save');
      return null;
    }
    const saved = { ...EMPTY, ...Object.fromEntries(Object.entries(res.data).map(([k, v]) => [k, v ?? EMPTY[k] ?? v])) };
    setPost(saved);
    // Keep typing that happened during the save.
    setF((cur) => ({ ...saved, ...Object.fromEntries(EDITABLE.filter((k) => cur[k] !== f[k]).map((k) => [k, cur[k]])) }));
    setSavedAt(Date.now());
    if (!post?.id) onCreated(saved.id);
    return saved;
  }, [f, post, user?.id, onCreated]);

  // Drafts save themselves two seconds after you stop typing.
  useEffect(() => {
    if (!dirty || !f?.title.trim() || (post && post.status === 'published')) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save({ quiet: true }), 2000);
    return () => clearTimeout(timer.current);
  }, [f, dirty, post, save]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const back = () => {
    if (dirty && post?.status === 'published' && !confirm('Leave without saving your changes?')) return;
    if (dirty && post?.status !== 'published') save({ quiet: true });
    onBack();
  };

  const publish = async () => {
    if (!confirm(`Publish "${f.title}"? Subscribers are emailed the first time a post is published.`)) return;
    const r = await save({ status: 'published' });
    if (r) toast.success('Published');
  };
  const unpublish = async () => {
    if (!confirm('Move this post back to drafts? It disappears from the blog.')) return;
    const r = await save({ status: 'draft' });
    if (r) toast.success('Moved to drafts');
  };

  const togglePin = async (on) => {
    if (on) {
      const { count } = await supabase.from('blog_posts').select('id', { count: 'exact', head: true }).eq('is_pinned', true).neq('id', post?.id || '00000000-0000-0000-0000-000000000000');
      if ((count || 0) >= MAX_PINNED) { toast.error(`At most ${MAX_PINNED} posts can be pinned. Unpin another first.`); return; }
    }
    set({ is_pinned: on });
  };

  const remove = async () => {
    if (!post?.id) { onBack(); return; }
    if (!confirm(`Delete "${post.title}"? This cannot be undone.`)) return;
    const { error } = await supabase.from('blog_posts').delete().eq('id', post.id);
    if (error) { toast.error('Could not delete'); return; }
    toast.success('Deleted');
    onBack();
  };

  if (!f) return <p className="p-8 text-sm text-gray-500">Loading…</p>;
  const isPublished = post?.status === 'published';

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col bg-white md:h-screen">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-gray-200 px-4 sm:px-5">
        <button onClick={back} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100"><ArrowLeft className="h-4 w-4" /> Posts</button>
        <span className="hidden text-sm text-gray-400 sm:inline">
          {isPublished ? 'Published' : 'Draft'}
          {saving ? ' · saving…' : dirty ? (isPublished ? ' · unsaved changes' : '') : savedAt ? ` · saved ${since(savedAt)}` : ''}
        </span>
        <div className="ml-auto flex gap-2">
          <button onClick={() => setPreview((p) => !p)} className="rounded-md border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50">{preview ? 'Edit' : 'Preview'}</button>
          {isPublished ? (
            <>
              <button onClick={unpublish} className="hidden rounded-md border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50 sm:block">Unpublish</button>
              <button onClick={async () => { if (await save()) toast.success('Updated'); }} disabled={!dirty || saving} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50">Update</button>
            </>
          ) : (
            <button onClick={publish} disabled={saving} className="rounded-md bg-wine-700 px-4 py-2 text-sm font-medium text-white hover:bg-wine-800 disabled:opacity-50">Publish</button>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[72ch] px-5 py-8 sm:px-8 sm:py-10">
            {preview ? (
              <article>
                {f.featured_image && <img src={f.featured_image} alt="" className="mb-8 aspect-[16/9] w-full rounded-lg object-cover" />}
                <p className="text-sm font-medium text-wine-700">{f.category}</p>
                <h1 className="mt-1 font-serif text-4xl font-semibold leading-tight" dir="auto">{f.title || 'Untitled'}</h1>
                <p className="mt-3 text-sm text-gray-500">{f.author_name}</p>
                <div className="prose prose-lg mt-8 max-w-none font-serif prose-headings:font-sans" dir="auto"
                  dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(f.content || '') }} />
              </article>
            ) : (
              <>
                <textarea
                  ref={titleRef}
                  rows={1}
                  value={f.title}
                  onChange={(e) => set({ title: e.target.value })}
                  placeholder="Title"
                  dir="auto"
                  className="w-full resize-none overflow-hidden border-0 p-0 font-serif text-4xl font-semibold leading-tight placeholder-gray-300 focus:outline-none focus:ring-0"
                />
                <div className="mt-6">
                  <RichTextEditor value={f.content} onChange={(v) => set({ content: v })} placeholder="Write the post" useBlogStyle />
                </div>
              </>
            )}
          </div>
        </main>

        <aside className="w-full shrink-0 space-y-5 overflow-y-auto border-t border-gray-200 bg-gray-50 p-5 text-sm lg:w-80 lg:border-l lg:border-t-0">
          <div>
            <label className="mb-1.5 block font-medium">Cover image</label>
            {f.featured_image
              ? <img src={f.featured_image} alt="" className="mb-2 aspect-[16/9] w-full rounded-md border border-gray-200 object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
              : <div className="mb-2 flex aspect-[16/9] items-center justify-center rounded-md border border-dashed border-gray-300 bg-white text-xs text-gray-400">No image</div>}
            <input value={f.featured_image} onChange={(e) => set({ featured_image: e.target.value })} placeholder="Paste an image link" className={INPUT} />
          </div>
          <div>
            <label className="mb-1.5 block font-medium">Summary</label>
            <textarea rows={3} value={f.excerpt} onChange={(e) => set({ excerpt: e.target.value })} className={INPUT} dir="auto" />
            <p className="mt-1 text-xs text-gray-500">Shown on the blog list and in the email to subscribers.</p>
          </div>
          <div>
            <label className="mb-1.5 block font-medium">Category</label>
            <SelectMenu value={f.category} onChange={(v) => set({ category: v })} options={CATEGORIES.map((c) => ({ value: c, label: c }))} ariaLabel="Category" />
          </div>
          <div>
            <label className="mb-1.5 block font-medium">Link</label>
            <div className="flex items-center rounded-md border border-gray-300 bg-white px-3 py-2 focus-within:border-wine-600">
              <span className="text-gray-400">/blog/</span>
              <input value={f.slug} onChange={(e) => { setSlugTouched(true); set({ slug: e.target.value }); }} onBlur={() => set({ slug: slugify(f.slug || f.title) })} className="min-w-0 flex-1 border-0 p-0 text-sm focus:outline-none focus:ring-0" />
            </div>
            {isPublished && post.slug !== slugify(f.slug) && <p className="mt-1 text-xs text-amber-700">Changing the link breaks links already shared.</p>}
          </div>
          <div>
            <label className="mb-1.5 block font-medium">Author</label>
            <input value={f.author_name} onChange={(e) => set({ author_name: e.target.value })} className={INPUT} />
          </div>
          <div>
            <label className="mb-1.5 block font-medium">About the author <span className="font-normal text-gray-500">· optional</span></label>
            <textarea rows={2} value={f.author_bio} onChange={(e) => set({ author_bio: e.target.value })} className={INPUT} />
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={!!f.is_pinned} onChange={(e) => togglePin(e.target.checked)} className="rounded text-wine-700 focus:ring-wine-600" />
            Pin to top of blog <span className="text-xs text-gray-500">(max {MAX_PINNED})</span>
          </label>
          <p className="text-xs text-gray-500">{isPublished ? `Published ${fmtDate(post.published_at)}.` : 'Subscribers are emailed when you publish.'}</p>
          {isPublished && <a href={`/blog/${post.slug}`} target="_blank" rel="noreferrer" className="block text-wine-700 hover:underline">Open on the blog</a>}
          <div className="border-t border-gray-200 pt-4">
            <button onClick={remove} className="text-red-700 hover:underline">Delete post</button>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function BlogAdmin() {
  const [params, setParams] = useSearchParams();
  const postParam = params.get('post');
  const editing = postParam !== null;

  const openPost = useCallback((id) => setParams({ post: id }), [setParams]);
  const back = useCallback(() => setParams({}), [setParams]);
  const created = useCallback((id) => setParams({ post: id }, { replace: true }), [setParams]);

  return (
    <StaffShell active="blog" wide={editing}>
      <Helmet><title>Blog | The FastTrack Madrasah</title></Helmet>
      {editing
        ? <PostEditor postId={postParam || null} onBack={back} onCreated={created} />
        : <PostList onOpen={openPost} onNew={() => setParams({ post: '' })} />}
    </StaffShell>
  );
}
