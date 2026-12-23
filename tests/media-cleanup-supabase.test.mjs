// The cases of media-cleanup.test.mjs once more, on a stand-in for Supabase (one store per process).
process.env.CLEANUP_TEST_STORE = "supabase";
await import("./media-cleanup.test.mjs");
