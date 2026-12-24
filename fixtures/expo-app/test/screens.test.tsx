// The screens with the app's own session, store and API client. Only the network and the database file are replaced.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import SignIn from "../src/app/sign-in";
import Tasks from "../src/app/index";
import { session, start, syncNow } from "../src/app-state";

jest.mock("../src/offline/db", () => ({ openDatabase: async () => jest.requireActual<typeof import("./sqlite")>("./sqlite").memoryDb() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => jest.requireActual<typeof import("node:crypto")>("node:crypto").randomUUID() }));

type Answer = { status: number; body?: unknown } | "offline";
let server: (at: string, body: { password?: string }) => Answer;
beforeEach(async () => {
  global.fetch = jest.fn(async (url: string, init: RequestInit) => {
    const answer = server(`${init.method} ${new URL(url).pathname}`, JSON.parse(String(init.body ?? "{}")));
    if (answer === "offline") throw new TypeError("Network request failed");
    return { ok: answer.status < 400, status: answer.status, json: async () => answer.body };
  }) as unknown as typeof fetch;
  await start();
});

const TOKENS = { accessToken: "a", refreshToken: "r", expiresIn: 600 };
async function fill(email: string, password: string) {
  await fireEvent.changeText(screen.getByLabelText("Email"), email);
  await fireEvent.changeText(screen.getByLabelText("Password"), password);
  await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
}

test("sign-in: an empty form, a wrong password and no network each say what to do; the right password signs in", async () => {
  server = (at, body) => (body.password === "right" ? { status: 200, body: TOKENS } : { status: 401 });
  await render(<SignIn />);
  await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByText("Enter your email and password.")).toBeOnTheScreen();
  await fill("ada@example.com", "wrong");
  expect(await screen.findByText("The email or the password is not right.")).toBeOnTheScreen();
  const online = server;
  server = () => "offline";
  await fill("ada@example.com", "right");
  expect(await screen.findByText("No connection. Check your network and try again.")).toBeOnTheScreen();
  expect(session.getStatus()).toBe("signedOut");
  server = online;
  await fill("ada@example.com", "right");
  await waitFor(() => expect(session.getStatus()).toBe("signedIn"));
});

test("tasks: a new task shows at once without a network and says that it waits", async () => {
  server = () => "offline";
  await render(<Tasks />);
  expect(await screen.findByText("No tasks yet. Add the first one above.")).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText("New task"), "Buy milk");
  await fireEvent.press(screen.getByRole("button", { name: "Add task" }));
  expect(await screen.findByRole("checkbox", { name: "Buy milk, Waiting to be sent" })).not.toBeChecked();
});

test("when the server ends the session during a sync, the person is signed out and the list is empty", async () => {
  server = () => ({ status: 401 });
  session.expire("a");
  await render(<Tasks />);
  expect(await screen.findByRole("checkbox", { name: /Buy milk/ })).toBeOnTheScreen();
  await act(() => syncNow(true)); // what pulling the list down does
  expect(session.getStatus()).toBe("signedOut");
  expect(await screen.findByText("No tasks yet. Add the first one above.")).toBeOnTheScreen();
});
