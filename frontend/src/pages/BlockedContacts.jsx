import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Avatar from "../components/Avatar.jsx";
import { getBlocks, unblockUser } from "../lib/api.js";

// Settings > Privacy > Blocked contacts.
export default function BlockedContacts() {
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const [error, setError] = useState("");

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else setError(err.message);
  }

  useEffect(() => {
    getBlocks().then(setList).catch(fail);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function unblock(p) {
    try {
      await unblockUser(p.id);
      setList((l) => l.filter((x) => x.id !== p.id));
    } catch (err) {
      fail(err);
    }
  }

  return (
    <Screen className="pb-10">
      <BackButton to="/settings/privacy" />
      <h1 className="mt-6 text-2xl font-bold">Blocked contacts</h1>
      <p className="mt-1 text-sm text-usmo-muted">Blocked people can't message you or find you.</p>

      {error && <p className="mt-4 text-sm text-usmo-error">{error}</p>}
      {!list && !error && <p className="mt-6 text-sm text-usmo-muted">Loading...</p>}
      {list?.length === 0 && <p className="mt-10 text-center text-sm text-usmo-muted">You haven't blocked anyone.</p>}

      <div className="mt-6 space-y-3">
        {list?.map((p) => (
          <div key={p.id} className="flex items-center gap-3 rounded-usmo border border-usmo-line bg-usmo-surface p-3">
            <Avatar name={p.display_name} src={p.avatar_url} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{p.display_name}</p>
              <p className="truncate text-xs text-usmo-muted">{p.username ? `@${p.username}` : "Bacbok user"}</p>
            </div>
            <button type="button" onClick={() => unblock(p)} className="rounded-usmo border border-usmo-line px-3 py-1.5 text-xs hover:bg-usmo-raised">
              Unblock
            </button>
          </div>
        ))}
      </div>
    </Screen>
  );
}
