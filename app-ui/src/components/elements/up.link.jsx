import { useLocation, useNavigate } from 'react-router-dom';

import { previousOfKey } from '../../utils/navigation.trail';
import { nameOfEntry } from '../../utils/page.names';

const pathOf = (path) => path.split('?')[0];

/**
 * The way up from a page, above the page: back to the page it was opened
 * from, named after it ("‹ Anna", "‹ Dashboard"), so that page is as it was
 * left. Opened otherwise (a link, a reload, from a running game or a setup)
 * it opens the page's parent: "to", named "label" ("‹ Players").
 */
const UpLink = ({ to, label }) => {
    const navigate = useNavigate();
    const location = useLocation();
    const previous = previousOfKey(location.key);
    const fromParent = previous && pathOf(previous.path) === pathOf(to);
    const origin = previous && !fromParent && pathOf(previous.path) !== location.pathname ? nameOfEntry(previous) : null;
    const back = fromParent || Boolean(origin);

    const onClick = (event) => {
        event.preventDefault();
        if (back) navigate(-1);
        else navigate(to);
    };

    return (
        <a href={back ? previous.path : to} className="up-link" onClick={onClick}>
            <i className="pi pi-angle-left" aria-hidden="true" />
            {origin ?? label}
        </a>
    );
};

export default UpLink;
