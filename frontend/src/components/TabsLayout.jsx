import { Outlet } from "react-router-dom";
import TabBar from "./TabBar.jsx";

// Any route nested inside this layout gets the bottom tab bar.
// <Outlet /> is where the current page (Chats, Settings, ...) appears.
export default function TabsLayout() {
  return (
    <>
      <Outlet />
      <TabBar />
    </>
  );
}
