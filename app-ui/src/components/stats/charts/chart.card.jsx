/**
 * Frame for one chart: a small heading and a line explaining what it shows.
 */
// bare: without its own card and title, inside a panel that has them (a dashboard widget)
const ChartCard = ({ title, description, children, className = '', bare = false }) => (bare
    ? (
        <div className={`d-flex flex-column h-100 ${className}`}>
            {description && <p className="text-faint fs-8 mt-0 mb-2">{description}</p>}
            <div className="flex-grow-1">{children}</div>
        </div>
    )
    : <section className={`chart-card bg-surface rounded-2 p-3 h-100 d-flex flex-column ${className}`}>
        <h3 className="chart-card-title fs-6 fw-semibold m-0">{title}</h3>
        {description && <p className="text-faint fs-8 mt-1 mb-2">{description}</p>}
        <div className="flex-grow-1">{children}</div>
    </section>);

export default ChartCard;
