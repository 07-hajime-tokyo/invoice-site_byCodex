import { expect, it } from "vitest";
import {translateMessages} from "./whatsappConversations";

it("does not call the translation service for an empty archive",async()=>{
  expect(await translateMessages([])).toMatchObject({failedChunks:0});
});
