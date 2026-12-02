import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Avatar from "../components/Avatar.jsx";
import { follow, getFollowers, getFollowing, unfollow } from "../lib/api.js";

// "Followers" or "Following" for one person, with a Follow button on each row.
export default function FollowList({ kind }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else setError(err.message);
  }

  useEffect(() => {
    setList(null);
    (kind === "followers" ? getFollowers(id) : getFollowing(id)).then(setList).catch(fail);
  }, [id, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggle(person) {
    setBusyId(person.id);
    try {
      if (person.i_follow) await unfollow(person.id);
      else await follow(person.id);
      setList((l) => l.map((x) => (x.id === person.id ? { ...x, i_follow: !x.i_follow } : x)));
    } catch (err) {
      fail(err);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Screen className="pb-10">
      <BackButton to={`/u/${id}`} />
      <h1 className="mt-6 text-2xl font-bold">{kind === "followers" ? "Followers" : "Following"}</h1>

      {error && <p className="mt-4 text-sm text-usmo-error">{error}</p>}
      {!list && !error && <p className="mt-6 text-sm text-usmo-muted">Loading...</p>}
      {list?.length === 0 && (
        <p className="mt-10 text-center text-sm text-usmo-muted">
          {kind === "followers" ? "No followers yet." : "Not following anyone yet."}
        </p>
      )}

      <div className="mt-6 space-y-3">
        {list?.map((p) => (
          <div
            key={p.id}
            className="flex items-center gap-3 rounded-usmo border border-usmo-line bg-usmo-surface p-3"
          >
            <Link to={`/u/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar name={p.display_name} src={p.avatar_url} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{p.display_name}</p>
                <p className="truncate text-xs text-usmo-muted">
                  {p.username ? `@${p.username}` : "Bacbok user"}
                </p>
              </div>
            </Link>
            {!p.is_me && (
              <button
                type="button"
                disabled={busyId === p.id}
                onClick={() => toggle(p)}
                className={
                  p.i_follow
                    ? "rounded-usmo border border-usmo-border px-4 py-2 text-xs hover:bg-usmo-raised disabled:opacity-50"
                    : "rounded-usmo bg-gradient-to-b from-usmo-red to-usmo-deep text-white px-4 py-2 text-xs font-semibold disabled:opacity-50"
                }
              >
                {p.i_follow ? "Following" : "Follow"}
              </button>
            )}
          </div>
        ))}
      </div>
    </Screen>
  );
}
