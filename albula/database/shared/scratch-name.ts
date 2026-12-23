// THE SCRATCH PLACE'S NAME, said once (later steps of the server core, 7; completeness review 2026-11-16, finding 14:
// it was written in three places, so a rename in one would have gone unnoticed in the others). The scratch place holds the
// scans only looked at (database/server/scratch.ts); it is served as a database under this name, never on the list of
// databases. Both halves of the database module take it from here; other modules' server halves ask the database module
// for it through the core's catalog of services ("say the scratch place's name", offers.ts).

/** The name the scratch place is served under, where a database's name would be. No database is listed under a name
 *  beginning with "~": none is made, brought in or added so (manage.ts folderNameFor and addToList, package.ts
 *  whereItWouldGo), and a folder named so by hand is left off the list and said in Manage databases (database.ts
 *  listDatabases, manage.ts notListed). */
export const SCRATCH = "~scratch";
