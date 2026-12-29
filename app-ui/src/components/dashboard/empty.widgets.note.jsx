import { t } from '../../utils/i18n';

/**
 * The widgets of a dashboard with nothing to show yet, named in one line
 * under the others instead of a panel each saying "no games yet".
 */
const EmptyWidgetsNote = ({ widgets }) => (
    <p className="dashboard-empty-note" role="note">
        <i className="pi pi-hourglass" aria-hidden="true" />
        <span>
            <span className="text-default fw-semibold">{t('Still empty: {{widgets}}.', { widgets: widgets.map(widget => widget.title).join(', ') })}</span>
            {' '}{t('They appear here as soon as there are games for them.')}
        </span>
    </p>
);

export default EmptyWidgetsNote;
