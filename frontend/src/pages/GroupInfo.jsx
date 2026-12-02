import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Avatar from "../components/Avatar.jsx";
import Input from "../components/Input.jsx";
import Button from "../components/Button.jsx";
import { getGroup, leaveGroup, removeGroupMember, renameGroup, setGroupRole } from "../lib/api.js";

const small = "rounded-usmo border border-usmo-line px-3 py-1.5 text-xs hover:bg-usmo-raised";

// Group info: the name, the people and their roles. Admins can rename, add, remove and promote.
export default function GroupInfo() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [group, setGroup] = useState(null);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else if (err.status === 404) navigate("/chats", { replace: true });
    else setError(err.message);
  }

  const load = () =>
    getGroup(id)
      .then((g) => {
        setGroup(g);
        setNewName(g.name);
      })
      .catch(fail);

  useEffect(() => {
    load();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Run an action, then reload the group so the screen shows the new state.
  async function act(fn) {
    setError("");
    try {
      await fn();
      await load();
    } catch (err) {
      fail(err);
    }
  }

  async function leave() {
    if (!window.confirm("Leave this group?")) return;
    try {
      await leaveGroup(id);
      navigate("/chats", { replace: true });
    } catch (err) {
      fail(err);
    }
  }

  const admin = group?.my_role === "admin";

  return (
    <Screen className="pb-10">
      <BackButton to={`/chat/${id}`} />

      {!group && !error && <p className="mt-6 text-sm text-usmo-muted">Loading...</p>}
      {error && <p className="mt-4 text-sm text-usmo-error">{error}</p>}

      {group && (
        <>
          <div className="mt-4 flex flex-col items-center text-center">
            <Avatar name={group.name} size={96} />
            <h1 className="mt-4 text-xl font-bold">{group.name}</h1>
            <p className="text-sm text-usmo-muted">{group.members.length} members</p>
          </div>

          {admin && (
            <div className="mt-6 flex items-end gap-2">
              <div className="flex-1">
                <Input label="Group name" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} />
              </div>
              <button
                type="button"
                disabled={!newName.trim() || newName.trim() === group.name}
                onClick={() => act(() => renameGroup(id, newName))}
                className="rounded-usmo bg-gradient-to-b from-usmo-red to-usmo-deep px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
              >
                Save
              </button>
            </div>
          )}

          {admin && (
            <div className="mt-4">
              <Button variant="secondary" onClick={() => navigate(`/chat/${id}/add`)}>
                Add people
              </Button>
            </div>
          )}

          <h2 className="mb-3 mt-8 text-sm font-semibold">Members</h2>
          <div className="space-y-2">
            {group.members.map((m) => {
              const isMe = m.id === group.me;
              return (
                <div key={m.id} className="flex items-center gap-3 rounded-usmo border border-usmo-line bg-usmo-surface p-3">
                  <Link to={isMe ? "/profile" : `/u/${m.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={m.display_name} src={m.avatar_url} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {m.display_name}
                        {isMe && <span className="font-normal text-usmo-muted"> (You)</span>}
                      </p>
                      <p className="truncate text-xs text-usmo-muted">{m.username ? `@${m.username}` : "Bacbok user"}</p>
                    </div>
                  </Link>
                  {m.role === "admin" && (
                    <span className="rounded-full bg-usmo-red/20 px-2 py-0.5 text-[11px] text-usmo-accent">Admin</span>
                  )}
                  {admin && !isMe && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => act(() => setGroupRole(id, m.id, m.role === "admin" ? "member" : "admin"))}
                        className={small}
                      >
                        {m.role === "admin" ? "Demote" : "Make admin"}
                      </button>
                      <button
                        type="button"
                        onClick={() => window.confirm(`Remove ${m.display_name}?`) && act(() => removeGroupMember(id, m.id))}
                        className={`${small} text-usmo-error`}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-8">
            <button type="button" onClick={leave} className="w-full rounded-usmo border border-usmo-line py-3 text-sm font-semibold text-usmo-error hover:bg-usmo-raised">
              Leave group
            </button>
          </div>
        </>
      )}
    </Screen>
  );
}
