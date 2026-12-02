import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Screen from "../components/Screen.jsx";
import BackButton from "../components/BackButton.jsx";
import Avatar from "../components/Avatar.jsx";
import { acceptRequest, getConnections, removeRequest } from "../lib/api.js";
import { useChat } from "../lib/chat.jsx";

const outline = "rounded-usmo border border-usmo-line px-3 py-1.5 text-xs hover:bg-usmo-raised";
const primary = "rounded-usmo bg-gradient-to-b from-usmo-red to-usmo-deep text-white px-3 py-1.5 text-xs font-semibold";

function Row({ item, children }) {
  return (
    <div className="flex items-center gap-3 rounded-usmo border border-usmo-line bg-usmo-surface p-3">
      <Link to={`/u/${item.user_id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar name={item.display_name} src={item.avatar_url} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{item.display_name}</p>
          <p className="truncate text-xs text-usmo-muted">
            {item.username ? `@${item.username}` : "Bacbok user"}
          </p>
        </div>
      </Link>
      <div className="flex gap-2">{children}</div>
    </div>
  );
}

function Section({ title, items, render }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-sm font-semibold">
        {title} <span className="text-usmo-muted">({items.length})</span>
      </h2>
      <div className="space-y-2">{items.map(render)}</div>
    </section>
  );
}

// Requests I received, requests I sent, and the people I'm connected with.
export default function Requests() {
  const navigate = useNavigate();
  const { subscribe, refreshRequests } = useChat();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  function fail(err) {
    if (err.status === 401) navigate("/welcome", { replace: true });
    else setError(err.message);
  }

  useEffect(() => {
    getConnections().then(setData).catch(fail);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Someone sent, accepted or declined a request while this screen is open: reload.
  useEffect(
    () =>
      subscribe((ev) => {
        if (ev.type === "request") getConnections().then(setData).catch(() => {});
      }),
    [subscribe]
  );

  async function accept(item) {
    try {
      await acceptRequest(item.connection_id);
      setData((d) => ({
        ...d,
        incoming: d.incoming.filter((x) => x.connection_id !== item.connection_id),
        connected: [item, ...d.connected],
      }));
      refreshRequests();
    } catch (err) {
      fail(err);
    }
  }

  // Decline, cancel and remove are the same server call; only the list differs.
  async function remove(item, list) {
    try {
      await removeRequest(item.connection_id);
      setData((d) => ({ ...d, [list]: d[list].filter((x) => x.connection_id !== item.connection_id) }));
      refreshRequests();
    } catch (err) {
      fail(err);
    }
  }

  const empty = data && !data.incoming.length && !data.outgoing.length && !data.connected.length;

  return (
    <Screen className="pb-10">
      <BackButton to="/people" />
      <h1 className="mt-6 text-2xl font-bold">Requests & connections</h1>

      {error && <p className="mt-4 text-sm text-usmo-error">{error}</p>}
      {!data && !error && <p className="mt-6 text-sm text-usmo-muted">Loading...</p>}
      {empty && <p className="mt-8 text-center text-sm text-usmo-muted">Nothing here yet.</p>}

      {data && (
        <>
          <Section
            title="Requests received"
            items={data.incoming}
            render={(item) => (
              <Row key={item.connection_id} item={item}>
                <button type="button" onClick={() => accept(item)} className={primary}>Accept</button>
                <button type="button" onClick={() => remove(item, "incoming")} className={outline}>Decline</button>
              </Row>
            )}
          />
          <Section
            title="Requests sent"
            items={data.outgoing}
            render={(item) => (
              <Row key={item.connection_id} item={item}>
                <button type="button" onClick={() => remove(item, "outgoing")} className={outline}>Cancel</button>
              </Row>
            )}
          />
          <Section
            title="Connected"
            items={data.connected}
            render={(item) => (
              <Row key={item.connection_id} item={item}>
                <button
                  type="button"
                  onClick={() => window.confirm("Remove this connection?") && remove(item, "connected")}
                  className={outline}
                >
                  Remove
                </button>
              </Row>
            )}
          />
        </>
      )}
    </Screen>
  );
}
