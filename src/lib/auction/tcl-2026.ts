export interface AuctionImportTeam {
  name: string;
  shortCode: string;
  primaryColor: string;
  logoUrl: string | null;
}

export interface AuctionImportPlayer {
  name: string;
  playingRole: "batter" | "bowler" | "all_rounder" | "wicketkeeper_batter";
  teamShortCode: string;
  photoUrl: string | null;
  soldPrice: number | null;
  stats: Record<string, string | number | null> | null;
}

export const TCL_AUCTION_TOURNAMENT = {
  name: "TCL Alirajpur Season 2026",
  slug: "tcl-alirajpur-2026",
  season: "2026",
  format: "T20" as const,
  oversPerInnings: 20,
};

export const TCL_AUCTION_TEAMS: AuctionImportTeam[] = [
  {
    "name": "Fakhri Club",
    "shortCode": "FKC",
    "primaryColor": "#f0b429",
    "logoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/team%20logo/e55707b6-554e-4eda-a7a3-4f415c69ebf1.jpeg?v=1795962268977"
  },
  {
    "name": "Fakhri Fighters",
    "shortCode": "FKF",
    "primaryColor": "#d97706",
    "logoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/team%20logo/1f23a56a-5b69-4099-b045-1c1db37a6dc5.jpeg?v=1795962304666"
  },
  {
    "name": "Flying Eagles",
    "shortCode": "FLE",
    "primaryColor": "#ca8a04",
    "logoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/team%20logo/e4504032-bf68-4f11-a937-78e0a1956dba.jpeg?v=1795962246235"
  },
  {
    "name": "Game Swingers",
    "shortCode": "GMS",
    "primaryColor": "#5a5a58",
    "logoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/team%20logo/c9d01247-84e4-4f78-b418-b0c1975987a6.jpeg?v=1795962228929"
  },
  {
    "name": "Merchant Blasters",
    "shortCode": "MCB",
    "primaryColor": "#29d3f5",
    "logoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/team%20logo/56def70d-5018-46e8-b06f-94c72b81d407.jpeg?v=1795962217977"
  },
  {
    "name": "Noble Challengers",
    "shortCode": "NBC",
    "primaryColor": "#f02828",
    "logoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/team%20logo/db26d96e-fbc8-4d92-9657-a8933aabffeb.jpeg?v=1795962204817"
  },
  {
    "name": "Raj Royals",
    "shortCode": "RJR",
    "primaryColor": "#012f7b",
    "logoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/team%20logo/f555db5a-0419-49d2-829f-d23f7df6252a.jpeg?v=1795962280174"
  },
  {
    "name": "Umrali Dynamites",
    "shortCode": "UMD",
    "primaryColor": "#eab308",
    "logoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/team%20logo/8127abb1-a239-43c5-8d8e-5678086087a3.jpeg?v=1795962292036"
  }
];

export const TCL_AUCTION_PLAYERS: AuctionImportPlayer[] = [
  {
    "name": "Abbas Palviwala",
    "playingRole": "batter",
    "teamShortCode": "FKC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/42433dd7-3556-49e1-9f1d-f595f90a35fb.jpeg?v=1796025242544",
    "soldPrice": 100,
    "stats": null
  },
  {
    "name": "Moiz Sondwawala",
    "playingRole": "batter",
    "teamShortCode": "FKC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/67788400-d52d-4771-80f2-0d966cd22d82.jpeg?v=1796035124361",
    "soldPrice": 100,
    "stats": {
      "matches": "5"
    }
  },
  {
    "name": "Mohammad Palawala",
    "playingRole": "batter",
    "teamShortCode": "FKC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/54a194c8-5588-4b2a-99c0-2ff41b288809.jpg?v=1796016409102",
    "soldPrice": 2000,
    "stats": {
      "runs": "22",
      "matches": "11",
      "strike_rate": "100",
      "highest_score": "8"
    }
  },
  {
    "name": "Aliasger Boot wala",
    "playingRole": "bowler",
    "teamShortCode": "FKC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/96222c6d-fd40-4047-9208-e68207c3cbc5.png?v=1796022875670",
    "soldPrice": 2000,
    "stats": {
      "runs": "15",
      "catches": "1",
      "economy": "12.70",
      "matches": "10",
      "wickets": "5",
      "strike_rate": "78.95",
      "best_bowling": "2/21",
      "highest_score": "7"
    }
  },
  {
    "name": "Husain Anis",
    "playingRole": "batter",
    "teamShortCode": "FKC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/ff90d7ea-fe19-4115-97ee-403b6a765da4.jpg?v=1796023004215",
    "soldPrice": 300,
    "stats": {
      "runs": "1",
      "matches": "7",
      "strike_rate": "33.33",
      "highest_score": "1"
    }
  },
  {
    "name": "Abbas Pala",
    "playingRole": "batter",
    "teamShortCode": "FKC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/8eba0cba-6ed4-4d3e-8cd0-d69cae1a21df.jpeg?v=1796016075175",
    "soldPrice": 4600,
    "stats": {
      "runs": "343",
      "fifties": "2",
      "matches": "18",
      "strike_rate": "202.96",
      "highest_score": "69"
    }
  },
  {
    "name": "Hatim Umrali",
    "playingRole": "all_rounder",
    "teamShortCode": "FKC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/ae28c562-ee10-4bc3-87e0-3187a3374909.jpeg?v=1796019722277",
    "soldPrice": 6600,
    "stats": {
      "runs": "207",
      "catches": "2",
      "economy": "9.41",
      "matches": "11",
      "wickets": "15",
      "run_outs": "1",
      "strike_rate": "256.84",
      "best_bowling": "3/12"
    }
  },
  {
    "name": "Burhanuddin Riyaz",
    "playingRole": "all_rounder",
    "teamShortCode": "FKC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/e08d25c3-ac5d-40b3-b540-33ec5c400dbb.jpeg?v=1796015789086",
    "soldPrice": 4000,
    "stats": {
      "runs": "35",
      "catches": "2",
      "economy": "21.05",
      "matches": "6",
      "wickets": "5",
      "strike_rate": "106.06",
      "best_bowling": "3/28",
      "highest_score": "16"
    }
  },
  {
    "name": "Husain japan",
    "playingRole": "batter",
    "teamShortCode": "FKF",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/8a28aca5-91b8-4ff0-8701-1f88c9b50e0b.jpeg?v=1796034397534",
    "soldPrice": 1400,
    "stats": null
  },
  {
    "name": "Mansoor Boot Wala",
    "playingRole": "batter",
    "teamShortCode": "FKF",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/6937903a-0d38-4d0c-b0b7-48674fcfbd75.jpeg?v=1796131870050",
    "soldPrice": 2200,
    "stats": {
      "runs": "8",
      "matches": "3",
      "strike_rate": "160",
      "highest_score": "8",
      "batting_average": "8"
    }
  },
  {
    "name": "Murtaza Palawala",
    "playingRole": "batter",
    "teamShortCode": "FKF",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/7fbb0ec4-e0bd-4be5-a725-c12d763b33e3.jpeg?v=1796023968233",
    "soldPrice": 2000,
    "stats": {
      "runs": "98",
      "matches": "14",
      "strike_rate": "166.10",
      "highest_score": "36"
    }
  },
  {
    "name": "Murtaza z. Motor",
    "playingRole": "batter",
    "teamShortCode": "FKF",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/996b78cf-5fc0-469b-8f81-8d8cd44a750b.jpg?v=1796102913873",
    "soldPrice": 900,
    "stats": {
      "runs": "73",
      "catches": "1",
      "economy": "19",
      "matches": "14",
      "wickets": "2",
      "run_outs": "1",
      "strike_rate": "178.05",
      "best_bowling": "2/15",
      "highest_score": "39"
    }
  },
  {
    "name": "Ammar Lightwala",
    "playingRole": "bowler",
    "teamShortCode": "FKF",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/9df42700-b077-4a09-95e2-be2e44d2100a.jpeg?v=1796021963447",
    "soldPrice": 2000,
    "stats": {
      "runs": "54",
      "catches": "2",
      "economy": "20",
      "matches": "13",
      "wickets": "2",
      "strike_rate": "186.21",
      "best_bowling": "1/7",
      "highest_score": "36"
    }
  },
  {
    "name": "Saifuddin Dahod wala",
    "playingRole": "batter",
    "teamShortCode": "FKF",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/1eeab42b-f3a4-4ff3-82ae-5138fe1c8226.jpg?v=1796019513708",
    "soldPrice": 3200,
    "stats": {
      "runs": "119",
      "catches": "1",
      "matches": "15",
      "run_outs": "1",
      "strike_rate": "208.77"
    }
  },
  {
    "name": "Husain Jaam",
    "playingRole": "all_rounder",
    "teamShortCode": "FKF",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/1dbda39c-3470-4d4d-ad10-01cc0b817ec9.jpg?v=1796023227927",
    "soldPrice": 4400,
    "stats": {
      "runs": "288",
      "economy": "15.78",
      "fifties": "2",
      "matches": "9",
      "wickets": "10",
      "run_outs": "1",
      "strike_rate": "240",
      "best_bowling": "2/17",
      "highest_score": "52"
    }
  },
  {
    "name": "Murtaza S Merchant",
    "playingRole": "all_rounder",
    "teamShortCode": "FKF",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/d07cf91a-b9fb-4d7b-9dcc-1956b538f66f.jpeg?v=1796015218043",
    "soldPrice": 3000,
    "stats": {
      "runs": "196",
      "catches": "4",
      "economy": "10.69",
      "matches": "17",
      "wickets": "16",
      "run_outs": "1",
      "strike_rate": "184.81",
      "best_bowling": "3/10",
      "highest_score": "37"
    }
  },
  {
    "name": "ali merchant",
    "playingRole": "bowler",
    "teamShortCode": "FLE",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/cbe691de-c04c-4640-b416-4521561a3e3f.jpeg?v=1796131889409",
    "soldPrice": 100,
    "stats": null
  },
  {
    "name": "Idris bootwala",
    "playingRole": "batter",
    "teamShortCode": "FLE",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/b5bd6cac-33e6-44cd-b12f-8b1b890ce5e2.jpeg?v=1796034562291",
    "soldPrice": 200,
    "stats": {
      "runs": "27",
      "matches": "3",
      "strike_rate": "337.5",
      "highest_score": "27"
    }
  },
  {
    "name": "Mufaddal Khundar",
    "playingRole": "bowler",
    "teamShortCode": "FLE",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/c3480f63-5c8e-4266-9ee3-16bdaa0a0b5b.jpg?v=1796016558903",
    "soldPrice": 300,
    "stats": {
      "runs": "1",
      "economy": "26.50",
      "matches": "3",
      "wickets": "0",
      "strike_rate": "20",
      "best_bowling": "0/53",
      "highest_score": "1"
    }
  },
  {
    "name": "Hatim sondwawala",
    "playingRole": "batter",
    "teamShortCode": "FLE",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/1609f36b-6805-47ae-95f9-41331a2b30a8.jpeg?v=1796035951486",
    "soldPrice": 4800,
    "stats": {
      "runs": "318",
      "fifties": "1",
      "matches": "16",
      "strike_rate": "205.16",
      "highest_score": "50"
    }
  },
  {
    "name": "Aziz Devhat",
    "playingRole": "batter",
    "teamShortCode": "FLE",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/57d7550a-3297-4d08-93c9-e9e4ea0f57f7.jpeg?v=1796102784749",
    "soldPrice": 600,
    "stats": {
      "runs": "16",
      "matches": "8",
      "strike_rate": "320",
      "highest_score": "6"
    }
  },
  {
    "name": "Hatim Merchant",
    "playingRole": "batter",
    "teamShortCode": "FLE",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/a7d6303a-8f36-45e9-9a94-7c1e13df61db.jpeg?v=1796015996742",
    "soldPrice": 900,
    "stats": {
      "runs": "98",
      "catches": "8",
      "matches": "12",
      "strike_rate": "168",
      "highest_score": "32"
    }
  },
  {
    "name": "Mufaddal Palawala",
    "playingRole": "all_rounder",
    "teamShortCode": "FLE",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/50df0a87-21cc-44c8-827b-b01b2e7d082b.jpeg?v=1796019796346",
    "soldPrice": 4000,
    "stats": {
      "runs": "123",
      "catches": "1",
      "economy": "12.22",
      "matches": "17",
      "wickets": "21",
      "run_outs": "3",
      "strike_rate": "205",
      "best_bowling": "4/16",
      "highest_score": "29"
    }
  },
  {
    "name": "Mohammad Merchant(tiger)",
    "playingRole": "all_rounder",
    "teamShortCode": "FLE",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/becafe4c-0f8a-4481-aa49-30079cbf3776.jpeg?v=1796016086614",
    "soldPrice": 9000,
    "stats": {
      "runs": "309",
      "catches": "3",
      "matches": "14",
      "wickets": "6",
      "run_outs": "2",
      "strike_rate": "237.69",
      "best_bowling": "1/12",
      "highest_score": "84"
    }
  },
  {
    "name": "Aziz umrali",
    "playingRole": "batter",
    "teamShortCode": "GMS",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/fdebf91f-51cd-4dcf-ad1e-e31ee30864a3.jpeg?v=1796136938662",
    "soldPrice": 1000,
    "stats": null
  },
  {
    "name": "Huzaifa Ladiwala",
    "playingRole": "batter",
    "teamShortCode": "GMS",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/83aa5aee-c3b4-4884-9fad-27744a43240d.jpg?v=1796019039404",
    "soldPrice": 200,
    "stats": {
      "runs": "7",
      "matches": "5",
      "strike_rate": "175",
      "highest_score": "7"
    }
  },
  {
    "name": "ibrahim silota",
    "playingRole": "bowler",
    "teamShortCode": "GMS",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/a7d93493-bc1d-45c3-b916-75aa5c9df83b.jpg?v=1796022778805",
    "soldPrice": 2000,
    "stats": {
      "runs": "23",
      "economy": "13.20",
      "matches": "11",
      "wickets": "1",
      "run_outs": "1",
      "strike_rate": "127.78",
      "best_bowling": "1/4",
      "highest_score": "10"
    }
  },
  {
    "name": "Hamza merchant",
    "playingRole": "batter",
    "teamShortCode": "GMS",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/2089bae7-0d69-4914-b299-d3ac2fec26e6.jpg?v=1796102852728",
    "soldPrice": 1400,
    "stats": {
      "runs": "91",
      "catches": "1",
      "matches": "10",
      "run_outs": "5",
      "strike_rate": "189.58",
      "highest_score": "40"
    }
  },
  {
    "name": "Hatim Khuzema Japan",
    "playingRole": "batter",
    "teamShortCode": "GMS",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/275dae28-c24d-40f8-b31d-378d268946a1.jpg?v=1796018239196",
    "soldPrice": 2400,
    "stats": {
      "runs": "263",
      "matches": "16",
      "strike_rate": "207.09",
      "highest_score": "38"
    }
  },
  {
    "name": "Husain Khanbhai",
    "playingRole": "batter",
    "teamShortCode": "GMS",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/0aa6195c-9b23-4b1d-8e54-34b7eaee7f5f.jpeg?v=1796018293163",
    "soldPrice": 2400,
    "stats": {
      "runs": "143",
      "matches": "11",
      "strike_rate": "242.37",
      "best_bowling": "1",
      "highest_score": "70"
    }
  },
  {
    "name": "Taha Merchant",
    "playingRole": "all_rounder",
    "teamShortCode": "GMS",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/895e3955-4862-4544-b4af-cdf0c5515147.jpeg?v=1796019178803",
    "soldPrice": 2200,
    "stats": {
      "runs": "42",
      "catches": "2",
      "economy": "15.69",
      "matches": "8",
      "wickets": "6",
      "strike_rate": "161.54",
      "best_bowling": "2/30",
      "highest_score": "19"
    }
  },
  {
    "name": "Mustafa Umraliwala(baba)",
    "playingRole": "all_rounder",
    "teamShortCode": "GMS",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/7ace5274-07ff-453a-9760-0f18cbebf207.jpeg?v=1796022035405",
    "soldPrice": 8200,
    "stats": {
      "runs": "363",
      "catches": "3",
      "economy": "14.10",
      "fifties": "1",
      "matches": "16",
      "wickets": "19",
      "run_outs": "1",
      "strike_rate": "234.19",
      "best_bowling": "4/17",
      "highest_score": "66"
    }
  },
  {
    "name": "Mufaddal H umraliwala",
    "playingRole": "bowler",
    "teamShortCode": "MCB",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/089add2d-ea3b-4043-9ae3-763731d5a634.jpeg?v=1796103043595",
    "soldPrice": 1800,
    "stats": {
      "runs": "2",
      "catches": "1",
      "economy": "16.33",
      "matches": "4",
      "wickets": "3",
      "strike_rate": "28.57",
      "best_bowling": "2/23",
      "highest_score": "1"
    }
  },
  {
    "name": "Mufaddal Hamid",
    "playingRole": "batter",
    "teamShortCode": "MCB",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/c14b72d1-1f70-499f-b508-c5f5eb50c9b3.jpg?v=1796022911406",
    "soldPrice": 300,
    "stats": {
      "runs": "7",
      "catches": "1",
      "matches": "10",
      "strike_rate": "87.5",
      "highest_score": "7",
      "batting_average": "7"
    }
  },
  {
    "name": "Mohammad katlery",
    "playingRole": "batter",
    "teamShortCode": "MCB",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/556a23a6-757e-45b6-b4e0-96fb47b1febe.jpeg?v=1796136680789",
    "soldPrice": 400,
    "stats": null
  },
  {
    "name": "Murtaza T. Merchant(charlie)",
    "playingRole": "batter",
    "teamShortCode": "MCB",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/e7beb103-6e5b-4b9c-8715-f17747730d5b.jpeg?v=1796019063714",
    "soldPrice": 5600,
    "stats": {
      "runs": "74",
      "catches": "3",
      "economy": "14.55",
      "matches": "9",
      "wickets": "5",
      "run_outs": "1",
      "strike_rate": "151.02",
      "best_bowling": "2/32",
      "highest_score": "40"
    }
  },
  {
    "name": "Husain Janab",
    "playingRole": "batter",
    "teamShortCode": "MCB",
    "photoUrl": null,
    "soldPrice": 200,
    "stats": null
  },
  {
    "name": "Qusai Rangpurwala",
    "playingRole": "batter",
    "teamShortCode": "MCB",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/270756ef-b10f-43fb-ad8f-56999419738c.jpg?v=1796022721260",
    "soldPrice": 600,
    "stats": {
      "runs": "6",
      "matches": "5",
      "strike_rate": "600",
      "highest_score": "6",
      "batting_average": "6"
    }
  },
  {
    "name": "Aliasger Sardi",
    "playingRole": "all_rounder",
    "teamShortCode": "MCB",
    "photoUrl": "https://drive.google.com/uc?export=view&id=1LfDFf5Z8NI2AJ4CSFWCspDhbaweUTQ6N",
    "soldPrice": 10600,
    "stats": {
      "runs": "201",
      "catches": "2",
      "economy": "7.82",
      "fifties": "1",
      "matches": "17",
      "wickets": "18",
      "strike_rate": "205.1",
      "best_bowling": "5/19",
      "highest_score": "52"
    }
  },
  {
    "name": "Husain Katlariwala",
    "playingRole": "all_rounder",
    "teamShortCode": "MCB",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/c45d9239-8a9d-476d-830b-e8ee5d77503e.jpg?v=1796015956051",
    "soldPrice": 100,
    "stats": null
  },
  {
    "name": "Abbas Motorwala",
    "playingRole": "batter",
    "teamShortCode": "NBC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/811dd8b0-bd52-4935-9516-71ae6aad5e4d.jpeg?v=1795960801874",
    "soldPrice": 5200,
    "stats": {
      "runs": "274",
      "matches": "11",
      "strike_rate": "246.85",
      "highest_score": "64"
    }
  },
  {
    "name": "Burhanuddin Merchant",
    "playingRole": "batter",
    "teamShortCode": "NBC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/144ea80e-40b1-42ff-921c-757f88b0343c.jpeg?v=1796035142871",
    "soldPrice": 1000,
    "stats": null
  },
  {
    "name": "taher chandpurwala",
    "playingRole": "bowler",
    "teamShortCode": "NBC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/dad14dc9-1b92-4624-900b-8564c2a62410.jpeg?v=1796136963407",
    "soldPrice": 100,
    "stats": null
  },
  {
    "name": "Yusuf Merchant",
    "playingRole": "batter",
    "teamShortCode": "NBC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/b0f36bb3-dd32-47bc-bab4-83c3245f24df.jpeg?v=1796019219444",
    "soldPrice": 1800,
    "stats": {
      "runs": "123",
      "catches": "2",
      "matches": "16",
      "run_outs": "4",
      "strike_rate": "147.78",
      "highest_score": "31"
    }
  },
  {
    "name": "Husaini  Sorwawala",
    "playingRole": "bowler",
    "teamShortCode": "NBC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/364c230c-ac97-4df4-9796-c8fac002e779.jpeg?v=1796023281093",
    "soldPrice": 1600,
    "stats": {
      "runs": "16",
      "catches": "1",
      "economy": "15.39",
      "matches": "9",
      "wickets": "8",
      "run_outs": "1",
      "strike_rate": "320",
      "best_bowling": "3/37",
      "highest_score": "6"
    }
  },
  {
    "name": "Fakhruddin Dahod Wala",
    "playingRole": "batter",
    "teamShortCode": "NBC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/ec44a69d-2fb5-4fba-a915-ffe9b5e93166.jpeg?v=1796100893168",
    "soldPrice": 300,
    "stats": {
      "runs": "99",
      "catches": "2",
      "matches": "12",
      "strike_rate": "150",
      "highest_score": "30"
    }
  },
  {
    "name": "Mufaddal Chisadiyawala",
    "playingRole": "all_rounder",
    "teamShortCode": "NBC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/fd8a436c-b006-4514-992b-bc2032d1b2a9.jpeg?v=1796015891687",
    "soldPrice": 5000,
    "stats": {
      "runs": "359",
      "catches": "3",
      "economy": "13.07",
      "fifties": "1",
      "matches": "16",
      "wickets": "17",
      "run_outs": "2",
      "strike_rate": "206.32",
      "best_bowling": "3/19",
      "highest_score": "53"
    }
  },
  {
    "name": "Abbas bhai Bootwala",
    "playingRole": "all_rounder",
    "teamShortCode": "NBC",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/d3e89d23-aee2-49a1-9510-77b92fd1cb37.jpeg?v=1796207256126",
    "soldPrice": 4800,
    "stats": null
  },
  {
    "name": "Aliakbar Bootwala",
    "playingRole": "batter",
    "teamShortCode": "RJR",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/25ec30ad-b792-4067-8145-38ae630925ef.png?v=1796022651220",
    "soldPrice": 5600,
    "stats": {
      "runs": "235",
      "catches": "3",
      "matches": "15",
      "run_outs": "3",
      "highest_score": "27"
    }
  },
  {
    "name": "Mustafa Anis",
    "playingRole": "batter",
    "teamShortCode": "RJR",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/d4030715-3387-4b11-9dd7-beef75e9cc53.jpeg?v=1796024262282",
    "soldPrice": 2200,
    "stats": null
  },
  {
    "name": "Juzar Mordiwala",
    "playingRole": "bowler",
    "teamShortCode": "RJR",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/ba2aa0fa-e3b9-4bde-a82a-0a95cca0e166.jpeg?v=1796016308642",
    "soldPrice": 200,
    "stats": {
      "runs": "8",
      "catches": "2",
      "economy": "16.63",
      "matches": "10",
      "wickets": "4",
      "run_outs": "2",
      "strike_rate": "133.33",
      "best_bowling": "1/14",
      "highest_score": "4"
    }
  },
  {
    "name": "Juzer Palviwala",
    "playingRole": "batter",
    "teamShortCode": "RJR",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/d8112b35-5979-4721-9ad3-efd0465a942a.jpeg?v=1796034436557",
    "soldPrice": 100,
    "stats": null
  },
  {
    "name": "Ammar Japan",
    "playingRole": "bowler",
    "teamShortCode": "RJR",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/ac4c1fd1-80b7-48e2-9ac4-4b7e64bdbe11.jpeg?v=1796015859831",
    "soldPrice": 100,
    "stats": {
      "runs": "20",
      "matches": "8",
      "strike_rate": "133.33",
      "highest_score": "14"
    }
  },
  {
    "name": "Husain jobatwala",
    "playingRole": "batter",
    "teamShortCode": "RJR",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/f56332fa-928b-472b-b7b7-193dce438415.JPG?v=1796034228970",
    "soldPrice": 300,
    "stats": {
      "runs": "6",
      "economy": "16",
      "matches": "3",
      "wickets": "0",
      "strike_rate": "600",
      "best_bowling": "0/16",
      "highest_score": "6"
    }
  },
  {
    "name": "Mustafa B umrali wala",
    "playingRole": "all_rounder",
    "teamShortCode": "RJR",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/359bc2fd-db12-4c3f-99c1-f50419a3f1c1.jpg?v=1796019137668",
    "soldPrice": 4800,
    "stats": {
      "runs": "119",
      "catches": "2",
      "economy": "17.11",
      "matches": "12",
      "wickets": "6",
      "run_outs": "3",
      "strike_rate": "146.91",
      "best_bowling": "2/44",
      "highest_score": "28"
    }
  },
  {
    "name": "Mufaddal B umraliwala",
    "playingRole": "all_rounder",
    "teamShortCode": "RJR",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/3b10c2ec-13a8-4cf1-8723-e6870141affa.jpeg?v=1795971648878",
    "soldPrice": 5000,
    "stats": {
      "runs": "181",
      "catches": "4",
      "economy": "12.93",
      "fifties": "1",
      "matches": "17",
      "wickets": "19",
      "run_outs": "3",
      "strike_rate": "203.37",
      "best_bowling": "4/18",
      "highest_score": "56"
    }
  },
  {
    "name": "Husain Rangpur",
    "playingRole": "batter",
    "teamShortCode": "UMD",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/2148d073-a304-4870-98c6-291f5d2ff468.png?v=1796019242327",
    "soldPrice": 400,
    "stats": {
      "runs": "7",
      "matches": "7",
      "strike_rate": "140",
      "highest_score": "7"
    }
  },
  {
    "name": "Mohammad Jobatwala",
    "playingRole": "batter",
    "teamShortCode": "UMD",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/d070a6d2-b396-4444-b759-c6a68e78f75e.jpeg?v=1796102964468",
    "soldPrice": 700,
    "stats": {
      "runs": "1",
      "catches": "1",
      "matches": "4",
      "strike_rate": "16.67",
      "highest_score": "1",
      "batting_average": "1"
    }
  },
  {
    "name": "Nazmuddin Pala",
    "playingRole": "batter",
    "teamShortCode": "UMD",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/ad0c621d-daab-40c5-9855-21aa98981893.jpeg?v=1796017918853",
    "soldPrice": 400,
    "stats": {
      "runs": "33",
      "catches": "2",
      "matches": "6",
      "strike_rate": "194.12",
      "highest_score": "22"
    }
  },
  {
    "name": "Mustafa S Motorwala",
    "playingRole": "batter",
    "teamShortCode": "UMD",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/71a38d56-b706-4220-a980-078b96ebe9d9.jpg?v=1796015400027",
    "soldPrice": 2400,
    "stats": {
      "runs": "157",
      "matches": "15",
      "strike_rate": "201.2",
      "highest_score": "63"
    }
  },
  {
    "name": "Taha Hamid",
    "playingRole": "bowler",
    "teamShortCode": "UMD",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/e65b7559-ee6e-4272-85e2-38340c2d2b4b.jpg?v=1796015534439",
    "soldPrice": 2000,
    "stats": {
      "runs": "1",
      "catches": "2",
      "economy": "12.87",
      "matches": "8",
      "wickets": "7",
      "strike_rate": "100",
      "best_bowling": "2/22",
      "highest_score": "1",
      "batting_average": "1"
    }
  },
  {
    "name": "Burhanuddin sorwawala",
    "playingRole": "batter",
    "teamShortCode": "UMD",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/7e1f2107-e9b0-4b33-a144-d882e057dd9b.jpeg?v=1796023311469",
    "soldPrice": 2200,
    "stats": {
      "runs": "59",
      "catches": "1",
      "matches": "6",
      "strike_rate": "203.45",
      "highest_score": "35"
    }
  },
  {
    "name": "Hatim Bootwala",
    "playingRole": "all_rounder",
    "teamShortCode": "UMD",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/11fdb87a-ae1f-45a6-aff0-f7c93ca9b1f5.jpeg?v=1796019095637",
    "soldPrice": 9000,
    "stats": {
      "runs": "298",
      "catches": "9",
      "economy": "10.29",
      "fifties": "2",
      "matches": "15",
      "wickets": "18",
      "run_outs": "2",
      "strike_rate": "225.76",
      "best_bowling": "3/9",
      "highest_score": "75"
    }
  },
  {
    "name": "Hasan Motor",
    "playingRole": "all_rounder",
    "teamShortCode": "UMD",
    "photoUrl": "https://qrkzabkialivypqaypiz.supabase.co/storage/v1/object/public/tcl%20player%20photos/5261318c-78fb-4138-b3c2-895cdd032739.jpg?v=1796016474390",
    "soldPrice": 2400,
    "stats": {
      "runs": "102",
      "catches": "1",
      "economy": "15.54",
      "matches": "14",
      "wickets": "16",
      "run_outs": "2",
      "strike_rate": "156.92",
      "best_bowling": "4/20",
      "highest_score": "40"
    }
  }
];
