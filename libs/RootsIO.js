/*
 * RootsIO.js
 * Copyright (c) 2014 Dan Kranz.  All rights reserved.
 * Release: December 18, 2026
 */

var Roots = Roots || {};

// ----- Local file using File API --------------------------------------------

// See: https://www.w3.org/TR/file-upload/

Roots.GetLocalFile = function (file, callback) {
  var reader = new FileReader();

  reader.onerror = function (e) {
    alert("Error reading: " + file.name);
    callback(undefined);
  };

  reader.onloadend = function (e) {
    var ext = file.name.slice((Math.max(0, file.name.lastIndexOf(".")) || Infinity) + 1);
    var f = {
      name: file.name,
      ext: ext,
      data: reader.result,
      source: "FileSystem"
    }
    callback(f);
  };

  // Read file into memory
  reader.readAsText(file);
}

// Attempt to determine the seperator character
// used by a CSV file, either comma, tab, percent sign, or semicolon.

Roots.initCSV = function (text) {
  var i; n = text.length;
  var ch, max;
  var comma = 0, tab = 0, psign = 0, semicolon = 0, lines = 0;

  for (i = 0; i < n; i++) {
    ch = text[i];
    if (ch === ',')
      comma += 1;
    else if (ch === '\t')
      tab += 1;
    else if (ch === '%')
      psign += 1;
    else if (ch === ';')
      semicolon += 1;
    else if (ch === '\n') {
      if (++lines > 10)
        break;
    }
  }

  max = Math.max(tab, comma, psign, semicolon);
  if (comma === max)
    return ',';
  if (semicolon === max)
    return ';';
  if (psign === max)
    return '%';
  return ('\t');
}

// Turn a CSV file into an array

Roots.parseCSV = function (text, seperator) {
  var i, ch, nf, test, sb;
  var inquote = false, firstLine = true;
  var n = text.length;
  sb = "";
  var columns = [];
  var arr = [];

  for (i = 0; i < n; i++) {
    ch = text[i];

    // Not in a quoted string
    if (!inquote) {

      // End of column
      if (ch === seperator) {
        columns.push(sb.replace(/\s+$/, ''));
        sb = "";
      }

      else {

        // End of line
        if (ch === '\n') {
          if (sb.length > 0)
            columns.push(sb.replace(/\s+$/, ''));
          sb = "";
          arr.push(columns);

          // Make sure that each row contains as many columns as the 1st row
          if (firstLine) {
            nf = columns.length;
            firstLine = false;
          }
          else {
            while (columns.length < nf) {
              columns.push("");
            }
          }

          columns = [];
          continue;
        }

        // Start quote
        if (ch === '"' && seperator != "\t")
          inquote = true;

        // Ignore leading white space
        else if ((ch === ' ' || ch === '\t') && sb.length === 0)
          continue;

        // Append a character to the column value, ignore carriage return character.
        else if (ch != '\r')
          sb += ch;
      }
    }

    // Inside a quoted string
    else {

      // Add to the quoted string
      if (ch != '"')
        sb += ch;

      // Closing quote?
      else {

        // Look at the next character.
        // Two quotes together are used for embedded quote marks.
        test = text[i + 1];

        // closing quote
        if (test != '"') {
          inquote = false;
        }

        // embedded quote
        else {
          ch = text[++i];
          sb += ch;
        }
      }
    }
  }

  // Close out the last column
  if (sb.length > 0)
    columns.push(sb.replace(/\s+$/, ''));

  if (columns.length > 0)
    arr.push(columns);

  return arr;
}

// ----- Google Drive ---------------------------------------------------------

// The CLIENT_ID, API_KEY, and APP_ID are obtained from the Google API Console.

var _clientId;
var _APIKey;
var _AppId;

var _scope = 'https://www.googleapis.com/auth/drive.file';
var _accessToken = null;
var _tokenExpiresAt = 0;
var _callback;

// A Helper to check if token is missing or expired (with a 60s buffer)
function isTokenValid() {
  const bufferMs = 60 * 1000;
  return Boolean(_accessToken && Date.now() < _tokenExpiresAt - bufferMs);
}

// A helper function that returns a Promise when Google OAuth is completed
function getGoogleAccessToken(clientId) {
  return new Promise((resolve, reject) => {

    // Ensure the Google SDK library has loaded completely
    if (typeof google === "undefined" || !google.accounts?.oauth2) {
      return reject(new Error("Google Identity Services SDK not loaded."));
    }

    // Initialize the token client
    const tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: _scope,
      //prompt: 'consent',
      callback: (response) => {
        if (response.error) {
          reject(new Error(`Google OAuth error: ${response.error}`));
        } else if (response.access_token) {
          _tokenExpiresAt = Date.now() + Number(response.expires_in) * 1000;
          resolve(response.access_token);
        }
      },
    });

    // Triggers the actual Google sign-in popup window
    tokenClient.requestAccessToken();
  });
}

// Start a Google Drive process

Roots.GDriveStart = async function (clientId, KeyKey, AppId, callback) {
  _clientId = clientId;
  _APIKey = KeyKey;
  _AppId = AppId;

  if (!isTokenValid()) {
    // Waits until the OAuth is complete
    _accessToken = await getGoogleAccessToken(_clientId);
  }
  if (callback) {
    _callback = callback;
    callback();
  }
}

// Google Picker - select a file

Roots.GDriveSelectFile = function (callback) {
  gapi.load('picker', function () {
    if (_accessToken) {
      const myView = new google.picker.DocsView(google.picker.ViewId.DOCS)
        .setIncludeFolders(true)
        .setSelectFolderEnabled(true)
        .setMode(google.picker.DocsViewMode.LIST)
        .setMimeTypes("text/csv,text/tab-separated-values,text/plain,application/json,application/octet-stream")
        .setParent("root");
      const sharedWithMeView = new google.picker.DocsView(google.picker.ViewId.DOCS)
        .setOwnedByMe(false)
        .setIncludeFolders(true)
        .setSelectFolderEnabled(true)
        .setMimeTypes("text/csv,text/tab-separated-values,text/plain,application/json,application/octet-stream")
        .setMode(google.picker.DocsViewMode.LIST);

      const picker = new google.picker.PickerBuilder()
        .setAppId(_AppId)
        .setOAuthToken(_accessToken)
        .setDeveloperKey(_APIKey)
        .addView(myView)
        .addView(sharedWithMeView)
        .setCallback(callback)
        .build();

      picker.setVisible(true);
    }
  });
}

// Get a file from Google Drive

Roots.GDriveGetFile = async function (file, callback) {
  const url = `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`;

  try {
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${_accessToken}`
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.text();

    const gfile = {
      name: file.name,
      ext: file.name.slice((Math.max(0, file.name.lastIndexOf(".")) || Infinity) + 1),
      id: file.id,
      parentId: file.parentId,
      data,
      source: "GDrive"
    };
    if (callback) {
      callback(gfile);
    }

  } catch (error) {
    console.error("Failed to retrieve Google Drive file:", error);
    throw error;
  }
};

// Write a file to Google Drive

Roots.GDrivePutFile = async function (file, callback) {
  let method = "POST";

  const gfile = new Blob([file.data], {
    type: "application/json"
  });

  let url = "https://www.googleapis.com/upload/drive/v3/files";

  if (file.id) {
    url += `/${file.id}`;
    method = "PATCH";
  }

  url += "?uploadType=multipart&fields=id,name,mimeType,parents,fileExtension,headRevisionId";

  const form = new FormData();

  form.append(
    "metadata",
    new Blob(
      [JSON.stringify({
        name: file.name,
        mimeType: "application/json"
      })],
      { type: "application/json" }
    )
  );

  form.append("file", gfile);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${_accessToken}`
      },
      body: form
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const result = await response.json();

    if (callback) {
      callback(result);
    }

  } catch (error) {
    console.error("Google Drive upload failed:", error);
    throw error;
  }
}

// ----- Get a file from a URL ------------------------------------------------

Roots.Wget = async function (url, callback) {
  try {
    const response = await fetch(url);

    // Check if the HTTP status is in the 200-299 range
    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }

    const data = await response.text();
    let file = {
      name: url.slice((Math.max(0, url.lastIndexOf("/")) || Infinity) + 1),
      ext: url.slice((Math.max(0, url.lastIndexOf(".")) || Infinity) + 1),
      data: data,
      source: "URL"
    };
    if (callback != undefined)
      callback(file);

  } catch (error) {
    console.error("Wget error:", error);
  }
}
