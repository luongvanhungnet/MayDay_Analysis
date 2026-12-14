// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import NativeApp from "./NativeApp";
import { storeSession } from "./api";
import { go } from "./navigation";

vi.mock("./CarePage", () => ({ default: () => <div>Care page</div> }));

function useTestSession(token = "test-token") {
  storeSession({
    token,
    user: { id: token, full_name: "Test user", phone: "0999999999", role: "admin" },
  });
}

function captureSchemaRequests(tables: string[] = []) {
  const fetcher = vi.fn(async (url: string) =>
    Response.json({
      code: 1000,
      data: url.endsWith("/data/schema")
        ? tables.map((name) => ({ name, columns: [], relations: [] }))
        : [],
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  return () => fetcher.mock.calls.filter(([url]) => url.endsWith("/data/schema")).length;
}

afterEach(() => {
  cleanup();
  storeSession(null);
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

it("loads schema only on opening advanced data and reuses it across navigation", async () => {
  useTestSession();
  const schemaRequests = captureSchemaRequests();
  render(<NativeApp />);
  expect(schemaRequests()).toBe(0);

  const advanced = screen.getByText("Hồ sơ chuyên sâu").closest("details")!;
  advanced.open = true;
  fireEvent(advanced, new Event("toggle"));
  await waitFor(() => expect(schemaRequests()).toBe(1));
  await act(() => go("?table=thuoc"));
  await act(() => go("?view=overview"));
  await act(() => go("?table=thuoc"));
  expect(schemaRequests()).toBe(1);
});

it("reuses schema after reload and clears it on account change and logout", async () => {
  useTestSession();
  history.replaceState(null, "", "?table=thuoc");
  const schemaRequests = captureSchemaRequests();

  async function openDataPage(expectedRequests: number) {
    const page = render(<NativeApp />);
    await screen.findByText("Không tìm thấy trang hoặc bạn không có quyền truy cập");
    expect(schemaRequests()).toBe(expectedRequests);
    page.unmount();
  }

  await openDataPage(1);
  await openDataPage(1);
  useTestSession("another-account");
  await openDataPage(2);
  storeSession(null);
  useTestSession("another-account");
  await openDataPage(3);
});

it("finds grouped tables from the menu search without opening a group first", async () => {
  useTestSession();
  const schemaRequests = captureSchemaRequests(["thuoc", "nhanvien"]);
  render(<NativeApp />);
  const search = screen.getByRole("textbox", { name: "Tìm chức năng" });

  fireEvent.change(search, { target: { value: "Danh mục chuyên môn" } });
  const medicine = await screen.findByRole("button", { name: "Danh mục thuốc" });
  expect(medicine.closest("details")?.open).toBe(true);
  expect(screen.queryByRole("button", { name: "Nhân viên" })).toBeNull();

  fireEvent.change(search, { target: { value: "Nhân sự" } });
  expect(await screen.findByRole("button", { name: "Nhân viên" })).toBeDefined();
  expect(schemaRequests()).toBe(1);
});
