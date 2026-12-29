'use client';

import * as React from 'react';
import ProductsTab from '../../../components/admin/tabs/ProductsTab';
import { DiagnosticsTab } from '../../../components/admin/tabs/DiagnosticsTab';
import { BannerTab } from '../../../components/admin/tabs/BannerTab';
import { AnalyticsTab } from '../../../components/admin/tabs/AnalyticsTab';
import { PricesTab } from '../../../components/admin/tabs/PricesTab';
import { FeedbackTab } from '../../../components/admin/tabs/FeedbackTab';

type AdminTab = 'products' | 'prices' | 'diagnostics' | 'analytics' | 'feedback' | 'banner';

export default function AdminClient() {
  const [tab, setTab] = React.useState<AdminTab>('products');

  const tabBtn = (id: AdminTab, label: string) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      className={[
        'whitespace-nowrap border-b-2 px-1 pb-3 text-sm font-medium',
        tab === id
          ? 'border-gray-900 text-gray-900 dark:border-gray-50 dark:text-gray-50'
          : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 dark:text-gray-400 dark:hover:text-gray-200',
      ].join(' ')}
    >
      {label}
    </button>
  );

  return (
    <div className="px-4 py-6">
      <div className="mb-6 border-b border-gray-200 dark:border-gray-800">
        <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Tabs">
          {tabBtn('products', 'Products')}
          {tabBtn('prices', 'Prices')}
          {tabBtn('diagnostics', 'Diagnostics')}
          {tabBtn('analytics', 'Analytics')}
          {tabBtn('feedback', 'Feedback')}
          {tabBtn('banner', 'Banner')}
        </nav>
      </div>

      {tab === 'analytics' ? (
        <AnalyticsTab />
      ) : (
        // These tabs only have light colors, so keep them on a light panel in dark mode.
        <div className="text-gray-900 dark:rounded-xl dark:bg-gray-50 dark:p-4">
          {tab === 'products' && <ProductsTab />}
          {tab === 'prices' && <PricesTab />}
          {tab === 'diagnostics' && <DiagnosticsTab />}
          {tab === 'feedback' && <FeedbackTab />}
          {tab === 'banner' && <BannerTab />}
        </div>
      )}
    </div>
  );
}
