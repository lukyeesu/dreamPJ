import React from 'react';

const Plans = ({
  stats = [],
  renderFilterCard,
  renderTable,
  filteredAndSortedActivities = [],
  renderBatchBanner
}) => {
  return (
    <div className="flex flex-col min-h-full pb-24 md:pb-6 gap-6">
      {/* 4 Summary KPI Cards */}
      {stats.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 px-4 sm:px-8 lg:px-10 pt-4">
          {stats.map((stat, index) => (
            <button
              key={index}
              type="button"
              onClick={stat.onClick}
              className="w-full text-left bg-white p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-100 shadow-[0_2px_12px_rgb(0,0,0,0.03)] hover:shadow-md hover:-translate-y-0.5 transition-colors duration-200 flex flex-col justify-between group cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
            >
              <span className="w-full flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-500">{stat.title}</span>
                <span className={`p-1.5 sm:p-2 rounded-xl group-hover:scale-110 transition-transform ${stat.bg} ${stat.color}`}>
                  <stat.icon className="w-4 h-4 sm:w-5 sm:h-5" />
                </span>
              </span>
              <span className="block text-xl sm:text-2xl lg:text-3xl font-black text-slate-900 tracking-tight tabular-nums">
                {stat.value}
              </span>
              <span className="w-full mt-1.5 pt-1.5 border-t border-slate-100 text-xs text-slate-500 font-medium flex items-center justify-between">
                <span>{stat.change}</span>
                {stat.onClick && (
                  <span className="text-indigo-600 font-bold opacity-0 group-hover:opacity-100 transition-opacity text-xs hidden sm:inline">
                    กรองข้อมูล →
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Smart Batch Delivery Alert Banner */}
      {renderBatchBanner && renderBatchBanner()}

      {/* Sticky Filter Toolbar */}
      {renderFilterCard && renderFilterCard()}

      {/* Main Table */}
      <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-sm overflow-hidden p-2 mx-4 sm:mx-8 lg:mx-10 mb-6">
        <div className="px-6 py-5 sm:px-8 sm:py-6 flex items-center justify-between border-b border-slate-50">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900">แผนงานทั้งหมด</h2>
        </div>
        {renderTable && renderTable(0, filteredAndSortedActivities)}
      </div>
    </div>
  );
};

export default React.memo(Plans);
