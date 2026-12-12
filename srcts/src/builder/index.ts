// Entry of the Builder bundle (spec 6.12, 8.1). The Builder front end is built
// from the shared modules; for now the entry only says which application this is.
import { describeEntry } from "@cnx/protocol";

console.info(describeEntry("builder"));
