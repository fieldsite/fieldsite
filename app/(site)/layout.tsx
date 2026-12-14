import Nav from '../components/Nav'

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div style={{ position: 'sticky', top: 0, zIndex: 50 }}>
        <Nav />
      </div>
      <div id="page-content">
        {children}
      </div>
    </>
  )
}
