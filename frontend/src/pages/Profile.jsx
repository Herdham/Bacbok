import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Avatar from "../components/Avatar.jsx";
import Button from "../components/Button.jsx";
import ProfileMenu from "../components/ProfileMenu.jsx";
import { acceptRequest, follow, getMe, getProfile, openDirect, sendRequest, unfollow } from "../lib/api.js";
import { useChat } from "../lib/chat.jsx";

// 1234 -> "1.2K", 2500000 -> "2.5M"
const fmt = (n) =>
  n >= 1e6
    ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`
    : n >= 1e3
    ? `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K`
    : String(n);

function Stat({ label, value, to }) {
  const body = (
    <>
      <p className="text-lg font-bold">{fmt(value)}</p>
      <p className="text-xs text-usmo-muted">{label}</p>
    </>
  );
  return to ? (
    <Link to={to} className="block hover:opacity-80">
      {body}
    </Link>
  ) : (
    <div>{body}</div>
  );
}

// /profile = your own page. /u/:id = anyone else's (or yours, same screen).
export default function Profile() {
  const { id: routeId } = useParams();
  const { refreshRequests } = useChat();
  const navigate = useNavigate();
  const [p, setP] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else setError(err.message);
  }

  useEffect(() => {
    setP(null);
    setError("");
    const load = routeId ? getProfile(routeId) : getMe().then((me) => getProfile(me.id));
    load.then(setP).catch(fail);
  }, [routeId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow / unfollow. The count changes instantly, and the server confirms.
  async function toggleFollow() {
    setBusy(true);
    try {
      if (p.i_follow) {
        await unfollow(p.id);
        setP((x) => ({ ...x, i_follow: false, followers_count: x.followers_count - 1 }));
      } else {
        await follow(p.id);
        setP((x) => ({ ...x, i_follow: true, followers_count: x.followers_count + 1 }));
      }
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  // The chat side: the same connection rules as the search results.
  async function askToChat() {
    setBusy(true);
    try {
      const res = await sendRequest(p.id);
      setP((x) =>
        res.status === "connected"
          ? { ...x, relation: "connected", action: "message" }
          : { ...x, relation: "pending_sent", action: "pending" }
      );
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function openChat() {
    setBusy(true);
    try {
      const res = await openDirect(p.id);
      navigate(`/chat/${res.conversation_id}`);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function acceptChat() {
    setBusy(true);
    try {
      await acceptRequest(p.connection_id);
      setP((x) => ({ ...x, relation: "connected", action: "message" }));
      refreshRequests();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen className="pb-10">
      <div className="flex items-center justify-between">
        <BackButton to={routeId ? undefined : "/settings"} />
        {p && !p.is_me && <ProfileMenu profile={p} onChanged={() => getProfile(p.id).then(setP).catch(fail)} />}
      </div>

      {error && <p className="mt-6 text-sm text-usmo-error">{error}</p>}
      {!p && !error && <p className="mt-6 text-sm text-usmo-muted">Loading...</p>}

      {p && (
        <>
          <div className="mt-4 flex flex-col items-center text-center">
            <Avatar name={p.display_name} src={p.avatar_url} size={96} />
            <h1 className="mt-4 text-xl font-bold">{p.display_name}</h1>
            {p.username && <p className="text-sm text-usmo-muted">@{p.username}</p>}
            {p.bio && <p className="mt-3 text-sm text-usmo-secondary">{p.bio}</p>}
          </div>

          <div className="mt-6 grid grid-cols-3 rounded-usmo border border-usmo-line bg-usmo-surface py-4 text-center">
            <Stat label="Posts" value={p.posts_count} />
            <Stat label="Followers" value={p.followers_count} to={`/u/${p.id}/followers`} />
            <Stat label="Following" value={p.following_count} to={`/u/${p.id}/following`} />
          </div>

          <div className="mt-4">
            {p.is_me ? (
              <Button variant="secondary" onClick={() => navigate("/profile/edit")}>
                Edit Profile
              </Button>
            ) : p.blocked_by_me ? (
              <p className="text-center text-sm text-usmo-muted">You blocked this person. Use the menu to unblock.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <Button
                  variant={p.i_follow ? "secondary" : "primary"}
                  onClick={toggleFollow}
                  disabled={busy}
                >
                  {p.i_follow ? "Following" : p.follows_me ? "Follow back" : "Follow"}
                </Button>

                {p.action === "request" && (
                  <Button variant="secondary" onClick={askToChat} disabled={busy}>
                    Request to chat
                  </Button>
                )}
                {p.action === "accept" && (
                  <Button variant="secondary" onClick={acceptChat} disabled={busy}>
                    Accept request
                  </Button>
                )}
                {p.action === "pending" && (
                  <Button variant="secondary" disabled>
                    Request sent
                  </Button>
                )}
                {p.action === "message" && (
                  <Button variant="secondary" onClick={openChat} disabled={busy}>
                    Message
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="mt-8 border-t border-usmo-line pt-4">
            <p className="text-sm font-semibold text-usmo-accent">Posts</p>
            <p className="mt-8 text-center text-sm text-usmo-muted">No posts yet.</p>
          </div>
        </>
      )}
    </Screen>
  );
}
