export default function CategoryNavigation({
  categories,
  selectedCategory,
  onSelectCategory,
  categoryCounts = {}
}) {
  return (
    <nav 
      aria-label="Shop Categories"
      className="border-y border-white/[0.05] bg-[#0B0B0B]/85 backdrop-blur-xl sticky top-[64px] sm:top-[69px] z-30"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto py-3 no-scrollbar scroll-smooth">
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            const count = categoryCounts[cat.id];

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`group relative whitespace-nowrap px-4 py-2 rounded-lg text-xs sm:text-sm font-heading tracking-wider uppercase transition-all duration-200 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#E11D2E] cursor-pointer ${
                  isSelected
                    ? 'text-[#F5F4F2] bg-white/[0.06] border border-[#E11D2E]/60 shadow-lg shadow-black/40'
                    : 'text-[#8C8C8C] hover:text-[#F5F4F2] hover:bg-white/[0.03] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span>{cat.label}</span>
                  {typeof count === 'number' && (
                    <span 
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                        isSelected 
                          ? 'bg-[#E11D2E] text-[#F5F4F2]' 
                          : 'bg-white/[0.06] text-[#8C8C8C] group-hover:text-[#F5F4F2]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
