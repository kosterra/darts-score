import { Button } from 'primereact/button';

import { relativeTime } from '../../utils/relative.time';
import { deletedIn } from '../../utils/unfinished.trainings';
import { t } from '../../utils/i18n';

/**
 * A training not finished last time, back when its page opened (it is kept in this browser so a
 * reload does not lose it): a quiet strip above the header that says so, when it was started, and
 * in how many days it goes on its own (deletesAt), and the way to a new one. onNew: the training's own
 * Stop (asks first once darts were thrown).
 */
const ResumedNote = ({ startedAt, deletesAt, onNew }) => (
    <div className="rules-resumed" role="status">
        <i className="pi pi-history" aria-hidden="true" />
        <span className="rules-resumed-text">
            {startedAt
                ? t('You are going on with the training you started {{when}}.', { when: relativeTime(startedAt) })
                : t('You are going on with a training you did not finish.')}
            {deletesAt && <> <span className="rules-resumed-deletes">{deletedIn(deletesAt)}.</span></>}
        </span>
        <Button type="button" label={t('Start a new one')} icon="pi pi-replay" size="small" severity="secondary" onClick={onNew} />
    </div>
);

export default ResumedNote;
