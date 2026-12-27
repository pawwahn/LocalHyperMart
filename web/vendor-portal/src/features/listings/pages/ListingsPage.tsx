import { useMemo, useState, type CSSProperties } from 'react';
import { usePortalChrome } from '@/shared/layout/PortalChromeContext';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner } from '@/shared/ui';
import { PillSegmentBar } from '@hlm-dates/PillSegmentBar';
import { VendorTableSkeleton } from '@/shared/VendorCommerceUx';
import { useVendorListings } from '../hooks/useVendorListings';
import { CatalogPicker } from '../components/CatalogPicker';
import { PublishedListings } from '../components/PublishedListings';

type ListingsTab = 'catalog' | 'mine';

export function ListingsPage({ active = true }: { active?: boolean }) {
  const { session } = useAuth();
  const {
    listings,
    masterItems,
    categories,
    visibleItems,
    visibleListings,
    listedByMaster,
    categoryId,
    setCategoryId,
    catalogQuery,
    setCatalogQuery,
    catalogStatus,
    setCatalogStatus,
    catalogImageFilter,
    setCatalogImageFilter,
    catalogPage,
    setCatalogPage,
    catalogPageSize,
    setCatalogPageSize,
    catalogTotal,
    catalogLoading,
    listingQuery,
    setListingQuery,
    listingStatus,
    setListingStatus,
    selected,
    drafts,
    rowErrors,
    loading,
    saving,
    actionId,
    error,
    notice,
    selectedCount,
    catalogStats,
    reload,
    invalidateAndReload,
    toggleItem,
    updateDraft,
    publishSelected,
    acknowledgePublish,
    toggleActive,
    deleteOwnListing,
    deleteSelectedListings,
    toggleListingOutOfStock,
    hideSelectedListings,
    showSelectedListings,
    saveListingPricing,
    saveBulkListingPricing,
    saveListingPhotos,
    uploadPhoto,
  } = useVendorListings();
  const [tab, setTab] = useState<ListingsTab>('catalog');
  const [excelNotice, setExcelNotice] = useState<string | null>(null);
  const [excelError, setExcelError] = useState<string | null>(null);

  const listingTabs = useMemo(
    () => [
      { id: 'catalog' as const, label: `Add products · ${catalogStats.notListed} left` },
      {
        id: 'mine' as const,
        label: `My listings · ${catalogStats.inMyListing}${catalogStats.inMyListing > 0 ? ` (${catalogStats.live} live)` : ''}`,
      },
    ],
    [catalogStats],
  );

  usePortalChrome(
    {
      title: 'Listings',
      onRefresh: () => void reload(),
    },
    active,
  );

  return (
    <div className="vp-page">
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {excelError ? (
        <Banner tone="danger">
          <span style={styles.excelError}>{excelError}</span>
        </Banner>
      ) : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}
      {excelNotice ? <Banner tone="success">{excelNotice}</Banner> : null}

      {loading ? (
        <VendorTableSkeleton tall />
      ) : (
        <>
          <PillSegmentBar
            className="vp-listings-tabs"
            value={tab}
            options={listingTabs}
            onChange={setTab}
            ariaLabel="Listings views"
            segmentRole="tablist"
            buttonRole="tab"
            dense
            fill
          />

          {tab === 'catalog' ? (
            <CatalogPicker
              categories={categories}
              categoryId={categoryId}
              onCategoryChange={setCategoryId}
              query={catalogQuery}
              onQueryChange={setCatalogQuery}
              statusFilter={catalogStatus}
              onStatusFilterChange={setCatalogStatus}
              imageFilter={catalogImageFilter}
              onImageFilterChange={setCatalogImageFilter}
              items={visibleItems}
              listedByMaster={listedByMaster}
              selected={selected}
              drafts={drafts}
              rowErrors={rowErrors}
              saving={saving}
              selectedCount={selectedCount}
              adminTotal={catalogStats.adminTotal}
              inMyListing={catalogStats.inMyListing}
              page={catalogPage}
              pageSize={catalogPageSize}
              totalItems={catalogTotal}
              loading={catalogLoading}
              onPageChange={setCatalogPage}
              onPageSizeChange={setCatalogPageSize}
              onToggle={toggleItem}
              onDraftChange={updateDraft}
              onPublish={publishSelected}
              onRefresh={acknowledgePublish}
              onExcelUploaded={invalidateAndReload}
              masterItems={masterItems}
              shopName={session?.shopName}
              onExcelNotice={(msg) => {
                setExcelNotice(msg);
                setTimeout(() => setExcelNotice(null), 8000);
              }}
              onExcelError={(msg) => {
                setExcelError(msg);
              }}
              onExcelUploadStart={() => setExcelError(null)}
            />
          ) : (
            <PublishedListings
              listings={listings}
              filteredListings={visibleListings}
              query={listingQuery}
              onQueryChange={setListingQuery}
              statusFilter={listingStatus}
              onStatusFilterChange={setListingStatus}
              actionId={actionId}
              onToggle={(listing) => void toggleActive(listing)}
              onDelete={(listing) => deleteOwnListing(listing)}
              onToggleOutOfStock={(listing) => void toggleListingOutOfStock(listing)}
              onHideSelected={(ids) => hideSelectedListings(ids)}
              onShowSelected={(ids) => showSelectedListings(ids)}
              onDeleteSelected={(ids) => deleteSelectedListings(ids)}
              bulkBusy={actionId === 'bulk' || actionId === 'bulk-pricing'}
              onSavePricing={saveListingPricing}
              onSaveBulkPricing={saveBulkListingPricing}
              onUploadPhoto={uploadPhoto}
              onSavePhotos={saveListingPhotos}
            />
          )}
        </>
      )}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  excelError: { whiteSpace: 'pre-wrap', display: 'block', fontSize: '0.88rem', lineHeight: 1.45 },
  muted: { color: 'var(--text-muted)' },
  tabs: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '0.4rem',
    padding: '0.3rem',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--border)',
    background: 'var(--bg-muted)',
  },
  tab: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.45rem',
    flexWrap: 'wrap',
    border: 'none',
    background: 'transparent',
    color: 'var(--text-muted)',
    borderRadius: 'var(--radius-md)',
    padding: '0.55rem 0.75rem',
    cursor: 'pointer',
    fontSize: '0.9rem',
    fontWeight: 700,
    fontFamily: 'inherit',
  },
  tabActive: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.45rem',
    flexWrap: 'wrap',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    borderRadius: 'var(--radius-md)',
    padding: '0.55rem 0.75rem',
    cursor: 'pointer',
    fontSize: '0.9rem',
    fontWeight: 800,
    fontFamily: 'inherit',
    boxShadow: 'var(--shadow-card)',
  },
  tabMeta: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: 'var(--text-muted)',
  },
};
