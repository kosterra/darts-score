import FoldSection from '../elements/fold.section';
import { inSections } from './dashboard.widgets';

/**
 * The widgets of a dashboard in their order and widths, in Bootstrap's rows:
 * the widgets side by side in a row are as tall as each other (their panels
 * fill the column). On a phone one under the other, in order.
 */
const DashboardGrid = ({ widgets, renderWidget }) => (
    <div className="row g-4">
        {widgets.map(widget => <div className={`dashboard-cell ${widget.cols ?? 'col-12'}`} key={widget.id}>{renderWidget(widget)}</div>)}
    </div>
);

/**
 * A dashboard in its sections: the widgets before the first heading as they
 * are, then each section under its title, foldable (open at first, kept on
 * this device per page: "page" names it), each in rows of its own; while
 * folded, a faint line names its widgets.
 */
export const DashboardSections = ({ page, widgets, renderWidget }) => (
    <>
        {inSections(widgets).map(({ section, widgets: inside }) => (section
            ? (
                <FoldSection key={section.id} id={`dashboard.${page}.${section.id}`} title={section.title} hint={inside.map(widget => widget.title).join(' · ')} defaultOpen className="dashboard-section">
                    <DashboardGrid widgets={inside} renderWidget={renderWidget} />
                </FoldSection>
            )
            : <DashboardGrid key="top" widgets={inside} renderWidget={renderWidget} />))}
    </>
);

export default DashboardGrid;
