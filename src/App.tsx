import { useEffect, useRef, useState, type FormEvent } from 'react'
import './App.css'

type SearchField = 'title' | 'author' | 'subject' | 'isbn'
type SearchScope = 'catalog' | 'shelf'
type Book = {
  key: string
  title?: string
  author_name?: string[]
  first_publish_year?: number
  cover_i?: number
  edition_count?: number
  isbn?: string[]
  subject?: string[]
  availability?: Availability
}
type SearchResponse = {
  docs?: Book[]
  num_found?: number
  numFound?: number
}

type Availability = 'available' | 'borrowed'
type ShelfBook = { id: string; title: string; author: string; year: string; isbn: string; availability: Availability }
const SHELF_STORAGE_KEY = 'lbrry-personal-shelf'

const PAGE_SIZE = 12

function App() {
  const [query, setQuery] = useState('')
  const [field, setField] = useState<SearchField>('title')
  const [searchScope, setSearchScope] = useState<SearchScope>('catalog')
  const [books, setBooks] = useState<Book[]>([])
  const [searchedFor, setSearchedFor] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [shelf, setShelf] = useState<ShelfBook[]>([])
  const [shelfReady, setShelfReady] = useState(false)
  const [shelfError, setShelfError] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ title: string; author: string; year: string; isbn: string; availability: Availability }>({ title: '', author: '', year: '', isbn: '', availability: 'available' })
  const requestVersion = useRef(0)

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(SHELF_STORAGE_KEY)
      if (stored) {
        const parsed: unknown = JSON.parse(stored)
        if (!Array.isArray(parsed) || parsed.some((item) => !item || typeof item.id !== 'string' || typeof item.title !== 'string')) throw new Error('Invalid saved shelf')
        setShelf((parsed as Omit<ShelfBook, 'availability'>[]).map((item) => ({ ...item, availability: (item as ShelfBook).availability === 'borrowed' ? 'borrowed' : 'available' })))
      }
    } catch {
      setShelfError('Your saved shelf could not be loaded. You can still add books during this session.')
    } finally { setShelfReady(true) }
  }, [])

  useEffect(() => {
    if (!shelfReady) return
    try { window.localStorage.setItem(SHELF_STORAGE_KEY, JSON.stringify(shelf)); setShelfError('') }
    catch { setShelfError('Your changes could not be saved in this browser. Check available storage and try again.') }
  }, [shelf, shelfReady])

  function openCreateForm() {
    setEditingId(null); setDraft({ title: '', author: '', year: '', isbn: '', availability: 'available' }); setFormOpen(true)
  }

  function openEditForm(book: ShelfBook) {
    setEditingId(book.id); setDraft({ title: book.title, author: book.author, year: book.year, isbn: book.isbn, availability: book.availability }); setFormOpen(true)
  }

  function saveShelfBook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const title = draft.title.trim()
    if (!title) return
    const book: ShelfBook = { id: editingId || (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`), title, author: draft.author.trim(), year: draft.year.trim(), isbn: draft.isbn.trim(), availability: draft.availability }
    setShelf((current) => editingId ? current.map((entry) => entry.id === editingId ? book : entry) : [book, ...current])
    setFormOpen(false)
  }

  function addSearchResult(book: Book) {
    const id = book.key || `${book.title || ''}-${book.author_name?.[0] || ''}`
    if (!book.title?.trim() || shelf.some((entry) => entry.id === id)) return
    setShelf((current) => [{ id, title: book.title!.trim(), author: book.author_name?.join(', ') || '', year: book.first_publish_year ? String(book.first_publish_year) : '', isbn: book.isbn?.[0] || '', availability: 'available' }, ...current])
  }

  async function searchBooks(term: string, searchField: SearchField, nextPage: number) {
    const version = ++requestVersion.current
    if (searchScope === 'shelf') {
      const normalized = term.toLocaleLowerCase()
      const matches = shelf.filter((book) => {
        const value = searchField === 'author' ? book.author : searchField === 'isbn' ? book.isbn : searchField === 'subject' ? '' : book.title
        return value.toLocaleLowerCase().includes(normalized)
      })
      setLoading(false)
      setError('')
      setSearchedFor(term)
      setBooks(matches.map((book) => ({ key: book.id, title: book.title, author_name: book.author ? [book.author] : [], first_publish_year: book.year ? Number(book.year) || undefined : undefined, isbn: book.isbn ? [book.isbn] : [] })))
      setTotal(matches.length)
      setPage(1)
      return
    }
    setLoading(true)
    setError('')
    setSearchedFor(term)
    const params = new URLSearchParams({
      [searchField]: term,
      page: String(nextPage),
      limit: String(PAGE_SIZE),
      fields: 'key,title,author_name,first_publish_year,cover_i,edition_count,isbn,subject',
    })

    try {
      const response = await fetch(`https://openlibrary.org/search.json?${params}`)
      if (!response.ok) throw new Error('The book catalog could not be reached. Please try again.')
      const data = (await response.json()) as SearchResponse
      if (version !== requestVersion.current) return
      setBooks(Array.isArray(data.docs) ? data.docs.map((book) => ({ ...book, availability: Math.random() < 0.5 ? 'available' : 'borrowed' })) : [])
      setTotal(data.num_found ?? data.numFound ?? 0)
      setPage(nextPage)
      setSearchedFor(term)
    } catch (cause) {
      if (version !== requestVersion.current) return
      setBooks([])
      setTotal(0)
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Please try again.')
    } finally {
      if (version === requestVersion.current) setLoading(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const term = query.trim()
    if (!term || loading) return
    void searchBooks(term, field, 1)
  }

  const totalPages = Math.ceil(total / PAGE_SIZE)

  return (
    <main className="app-shell">
      <header className="site-header">
        <a className="brand" href="#top" aria-label="LBRRY home">
          <img className="brand-mark" src="/images.jpg" alt="" />
          <span>LBRRY<span className="brand-dot">.</span></span>
        </a>
        <span className="header-note">A world of books, one search away</span>
      </header>

      <section className="hero" id="top">
        <div className="hero-copy">
          <span className="eyebrow"><span className="eyebrow-line" /> YOUR NEXT CHAPTER STARTS HERE</span>
          <h1>Find a book<br />worth <em>getting lost in.</em></h1>
          <p className="hero-description">Explore millions of books and discover the one you’ve been looking for.</p>
          <form className="search-form" onSubmit={handleSubmit}>
            <label className="visually-hidden" htmlFor="book-search">Search books</label>
            <span className="search-icon" aria-hidden="true">⌕</span>
            <input
              id="book-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchScope === 'shelf' ? 'Search your shelf...' : 'Search for a title, author, or ISBN...'}
              maxLength={200}
            />
            <label className="visually-hidden" htmlFor="search-field">Search by</label>
            <label className="visually-hidden" htmlFor="search-scope">Search in</label>
            <select id="search-scope" value={searchScope} onChange={(event) => setSearchScope(event.target.value as SearchScope)}>
              <option value="catalog">Catalog</option>
              <option value="shelf">Your shelf</option>
            </select>
            <select id="search-field" value={field} onChange={(event) => setField(event.target.value as SearchField)}>
              <option value="title">Title</option>
              <option value="author">Author</option>
              <option value="subject">Subject</option>
              <option value="isbn">ISBN</option>
            </select>
            <button type="submit" disabled={loading || !query.trim()}>{loading ? 'Searching…' : 'Search'} <span aria-hidden="true">↗</span></button>
          </form>
          <p className="search-hint">Search by title, author, subject, or ISBN</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="sun-disc" />
          <div className="floating-note note-one">“A reader lives<br />a thousand lives.”</div>
          <div className="book book-back"><span /></div>
          <div className="book book-mid"><span /></div>
          <div className="book book-front"><span /></div>
          <div className="floating-note note-two">01 <i /> FIND YOUR NEXT READ</div>
          <div className="art-spark spark-one">✳</div><div className="art-spark spark-two">✦</div>
        </div>
      </section>

      <section className="results-section" aria-live="polite" aria-busy={loading}>
        <div className="section-heading">
          <div>
            <span className="eyebrow">THE CATALOG</span>
            <h2>{searchedFor ? <>Results for <em>“{searchedFor}”</em></> : 'A few places to begin'}</h2>
          </div>
          {searchedFor && !loading && !error && <span className="result-count">{total.toLocaleString()} books found</span>}
        </div>
        {searchedFor && searchScope === 'catalog' && !loading && !error && books.length > 0 && <p className="availability-note">Sample availability only; statuses are randomly assigned.</p>}

        {error && <div className="notice error-notice" role="alert"><strong>We couldn’t load the catalog.</strong><span>{error}</span><button onClick={() => void searchBooks(searchedFor || query.trim(), field, page)}>Try again</button></div>}
        {loading && <div className="loading-state"><span className="spinner" />Finding your next read…</div>}
        {!loading && !error && searchedFor && books.length === 0 && <div className="notice empty-notice"><span className="empty-icon">⌕</span><h3>No books found</h3><p>Try another spelling or search by a different detail.</p></div>}

        {!loading && !error && books.length > 0 && <>
          <div className="book-grid">
            {books.map((book, index) => {
              const shelfBook = shelf.find((entry) => entry.id === (book.key || `${book.title || ''}-${book.author_name?.[0] || ''}`))
              const href = searchScope === 'shelf' ? undefined : book.key?.startsWith('/works/') ? `https://openlibrary.org${book.key}` : `https://openlibrary.org/search?q=${encodeURIComponent(book.title || searchedFor)}`
              const availability = shelfBook?.availability || book.availability
              return <article className="book-card" key={`${book.key}-${index}`}>
                <a className="cover-link" href={href || '#personal-shelf'} onClick={href ? undefined : (event) => event.preventDefault()} target={href ? '_blank' : undefined} rel={href ? 'noreferrer' : undefined} aria-label={href ? `View ${book.title || 'book'} on Open Library` : `${book.title || 'Book'} from your personal shelf`}>
                  {book.cover_i ? <img className="book-cover" src={`https://covers.openlibrary.org/b/id/${book.cover_i}-M.jpg`} alt={`Cover of ${book.title || 'book'}`} loading="lazy" /> : <div className={`cover-placeholder cover-tone-${index % 4}`}><span className="placeholder-label">LBRRY / OPEN LIBRARY</span><span className="placeholder-title">{book.title || 'Untitled'}</span><span className="placeholder-rule" /></div>}
                  <span className="cover-open" aria-hidden="true">↗</span>
                </a>
                <div className="book-info"><h3>{href ? <a href={href} target="_blank" rel="noreferrer">{book.title || 'Untitled'}</a> : (book.title || 'Untitled')}</h3>
                  <p className="book-author">{book.author_name?.join(', ') || 'Unknown author'}</p>
                  {availability && <span className={`availability-badge ${availability}`}>{availability === 'available' ? 'Available' : 'Borrowed'}</span>}
                  <div className="book-meta">{book.first_publish_year && <span>{book.first_publish_year}</span>}{book.first_publish_year && book.edition_count ? <i /> : null}{book.edition_count ? <span>{book.edition_count} editions</span> : null}</div>
                  {book.title && searchScope === 'catalog' && <button className="shelf-action" onClick={() => addSearchResult(book)} disabled={Boolean(shelfBook)}>{shelfBook ? 'In your shelf' : '+ Add to shelf'}</button>}
                </div>
              </article>
            })}
          </div>
          {totalPages > 1 && <nav className="pagination" aria-label="Search result pages"><button onClick={() => void searchBooks(searchedFor, field, page - 1)} disabled={page <= 1 || loading}>← <span>Previous</span></button><span>Page <strong>{page}</strong> of {totalPages}</span><button onClick={() => void searchBooks(searchedFor, field, page + 1)} disabled={page >= totalPages || loading}><span>Next</span> →</button></nav>}
        </>}

        {!searchedFor && !loading && <div className="starter-grid">
          <button className="starter-card" onClick={() => { setQuery('Pride and Prejudice'); setField('title'); void searchBooks('Pride and Prejudice', 'title', 1) }}><span className="starter-number">01</span><span className="starter-title">Timeless classics</span><span className="starter-subtitle">Stories that stay with you</span><span className="starter-arrow">↗</span></button>
          <button className="starter-card" onClick={() => { setQuery('Ursula K. Le Guin'); setField('author'); void searchBooks('Ursula K. Le Guin', 'author', 1) }}><span className="starter-number">02</span><span className="starter-title">Remarkable authors</span><span className="starter-subtitle">Meet a new favorite voice</span><span className="starter-arrow">↗</span></button>
          <button className="starter-card" onClick={() => { setQuery('Science fiction'); setField('subject'); void searchBooks('Science fiction', 'subject', 1) }}><span className="starter-number">03</span><span className="starter-title">New worlds</span><span className="starter-subtitle">See where a story takes you</span><span className="starter-arrow">↗</span></button>
        </div>}
      </section>

      <section className="personal-shelf" aria-labelledby="shelf-heading">
        <div className="section-heading"><div><span className="eyebrow">YOUR COLLECTION</span><h2 id="shelf-heading">Your <em>personal shelf.</em></h2></div><button className="add-book-button" onClick={openCreateForm}>+ Add a book</button></div>
        {shelfError && <p className="shelf-error" role="alert">{shelfError}</p>}
        {formOpen && <form className="shelf-form" onSubmit={saveShelfBook}>
          <div className="shelf-form-heading"><h3>{editingId ? 'Edit book details' : 'Add a book to your shelf'}</h3><button type="button" className="form-close" onClick={() => setFormOpen(false)} aria-label="Close form">×</button></div>
          <label>Title <input required maxLength={200} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
          <label>Author <input maxLength={160} value={draft.author} onChange={(event) => setDraft({ ...draft, author: event.target.value })} /></label>
          <label>First published <input inputMode="numeric" maxLength={4} pattern="[0-9]{0,4}" value={draft.year} onChange={(event) => setDraft({ ...draft, year: event.target.value })} /></label>
          <label>ISBN <input maxLength={20} value={draft.isbn} onChange={(event) => setDraft({ ...draft, isbn: event.target.value })} /></label>
          <label>Availability <select value={draft.availability} onChange={(event) => setDraft({ ...draft, availability: event.target.value as Availability })}><option value="available">Available</option><option value="borrowed">Borrowed</option></select></label>
          <div className="shelf-form-actions"><button type="button" className="cancel-button" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="add-book-button">{editingId ? 'Save changes' : 'Add to shelf'}</button></div>
        </form>}
        {shelf.length === 0 ? <div className="shelf-empty"><span>Keep your next reads close.</span><p>Add a book from your search results or create an entry for one you already love.</p><button onClick={openCreateForm}>Add your first book <span aria-hidden="true">→</span></button></div> : <div className="shelf-list">
          {shelf.map((book, index) => <article className="shelf-book" key={book.id}><div className={`shelf-book-mark cover-tone-${index % 4}`} aria-hidden="true"><span>{book.title.slice(0, 1).toUpperCase()}</span></div><div className="shelf-book-details"><h3>{book.title}</h3><p>{book.author || 'Unknown author'}</p><div className="book-meta">{book.year && <span>{book.year}</span>}{book.isbn && <><i /><span>ISBN {book.isbn}</span></>}</div><span className={`availability-badge ${book.availability}`}>{book.availability === 'available' ? 'Available' : 'Borrowed'}</span></div><div className="shelf-book-actions"><button onClick={() => openEditForm(book)}>Edit</button><button className="delete-action" onClick={() => setShelf((current) => current.filter((entry) => entry.id !== book.id))} aria-label={`Delete ${book.title}`}>Delete</button></div></article>)}
        </div>}
      </section>
      <footer className="site-footer"><span>Good books. Good company.</span><span>Powered by <a href="https://openlibrary.org/" target="_blank" rel="noreferrer">Open Library</a> <span aria-hidden="true">↗</span></span></footer>
    </main>
  )
}

export default App

