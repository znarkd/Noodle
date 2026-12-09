/*
 * RootsIO.js
 * Copyright (c) 2014 Dan Kranz.  All rights reserved.
 * Release: December 8, 2026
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

var _ci = '';
var _ak = '';
var _ai = '';

var _scope = 'https://www.googleapis.com/auth/drive.file';

var _accessToken = null;
var _tokenExpiresAt = 0;
var _callback;

function driveSetup() {
  return new Promise((resolve) => {
    if (!_accessToken) {
      Roots.Wget("https://raw.githubusercontent.com/znarkd/Noodle/refs/heads/master/sample%20data/sample.ndl", function (file) {
        let ary = new NoodleDatabase(file.data);
        let arx = new Noodle(ary);
        arx.InitializeView();
        arx.EnterColumnar(1);
        arx.EnterColumnar(2);
        arx.EnterColumnar(3);
        arx.GenerateView();
        let nline = arx.LineCount(1);
        for (let i = 1; i <= nline; i++) {
          _ak += arx.GetValue(1, i, 2);
          _ci += arx.GetValue(1, i, 3);
        }
        _ak = _ak.replace(/\s+$/, '');
        _ci = _ci.replace(/\s+$/, '');
        _ai = _ci.substring(0, 12);
      });
    }
    resolve("Done");
  });
}


// 2. Helper to check if token is missing or expired (with a 60s buffer)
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
      client_id: _ci,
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

Roots.GDriveStart = async function (callback) {
  await driveSetup();
  if (!isTokenValid()) {
    // Waits until the OAuth is complete
    _accessToken = await getGoogleAccessToken(_ci);
  }
  if (callback) {
    _callback = callback;
    callback();
  }
}

Roots.GDriveSelectFile = function (callback) {
  gapi.load('picker', function () {
    if (_accessToken) {
      const myView = new google.picker.DocsView(google.picker.ViewId.DOCS)
        .setIncludeFolders(true)
        .setSelectFolderEnabled(true)
        .setMode(google.picker.DocsViewMode.LIST)
        .setMimeTypes("text/csv,text/tab-separated-values,text/plain,application/json")
        .setParent("root");
      const sharedWithMeView = new google.picker.DocsView(google.picker.ViewId.DOCS)
        .setOwnedByMe(false)
        .setIncludeFolders(true)
        .setSelectFolderEnabled(true)
        .setMimeTypes("text/csv,text/tab-separated-values,text/plain,application/json")
        .setMode(google.picker.DocsViewMode.LIST);

      const picker = new google.picker.PickerBuilder()
        .setAppId(_ai)
        .setOAuthToken(_accessToken)
        .setDeveloperKey(_ak)
        .addView(myView)
        .addView(sharedWithMeView)
        .setCallback(callback)
        .build();

      picker.setVisible(true);
    }
  });
}

// Get a list of files from Google Drive

Roots.GDriveList = function (callback, parentId) {
  var url = 'https://www.googleapis.com/drive/v3/files?';
  url += "fields=files(id,name,mimeType,parents,fileExtension,headRevisionId)&q=";
  if (parentId === undefined)
    url += "\"root\" in parents and trashed=false";
  else {
    url += parentId;
    url += " in parents and trashed=false";
  }
  url += " and mimeType != 'application/vnd.google-apps.document'";
  url += " and mimeType != 'application/vnd.google-apps.spreadsheet'";
  url += " and (mimeType = 'application/vnd.google-apps.folder'";
  url += " or fileExtension = 'ndl'";
  url += " or fileExtension = 'csv'";
  url += " or fileExtension = 'json')";
  url += "&pageSize=1000";

  var xhr = new XMLHttpRequest();
  xhr.onload = function () {
    if (this.status == 200 && this.responseText != null) {
      if (callback != undefined)
        callback(this.responseText);
    }
  };
  xhr.open('GET', url);
  xhr.setRequestHeader('Authorization', 'Bearer ' + _accessToken);
  xhr.send();
}

// Get a file from Google Drive

Roots.GDriveGetFile = function (file, callback) {
  var url = 'https://www.googleapis.com/drive/v3/files/' + file.id + '?alt=media';

  var xhr = new XMLHttpRequest();
  xhr.onload = function (e) {
    if (this.status == 200 && this.responseText != null) {
      var gfile = {
        name: file.name,
        ext: file.name.slice((Math.max(0, file.name.lastIndexOf(".")) || Infinity) + 1),
        id: file.id,
        parentId: file.parentId,
        data: this.responseText,
        source: "GDrive"
      };
      if (callback != undefined)
        callback(gfile);
    }
  };
  xhr.open('GET', url);
  xhr.setRequestHeader('Authorization', 'Bearer ' + _accessToken);
  xhr.send();
}

// Write a file to Google Drive
// https://tanaikech.github.io/2018/08/13/upload-files-to-google-drive-using-javascript/

Roots.GDrivePutFile = function (file, callback) {
  var method = "POST", metadata, form;
  var gfile = new Blob([file.data], { type: 'application/json' });
  var url = "https://www.googleapis.com/upload/drive/v3/files";

  if (file.id != undefined) {
    url += "/" + file.id;
    method = "PATCH";
  }

  url += "?uploadType=multipart&fields=id,name,mimeType,parents,fileExtension,headRevisionId";
  metadata = {
    'name': file.name,
    'mimeType': 'application/json'
  };
  form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', gfile);

  var xhr = new XMLHttpRequest();
  xhr.open(method, url);
  xhr.setRequestHeader('Authorization', 'Bearer ' + _accessToken);
  xhr.responseType = 'json';
  xhr.onload = function () {
    callback(xhr.response);
  };
  xhr.send(form);
}

// ----- Get a file from a URL ------------------------------------------------

Roots.Wget = function (url, callback) {
  var xhr = new XMLHttpRequest();

  xhr.onerror = function (e) {
    alert("An error occurred");
  }

  xhr.onload = function (e) {
    if (this.status == 200 && this.responseText != null) {
      var file = {
        name: url.slice((Math.max(0, url.lastIndexOf("/")) || Infinity) + 1),
        ext: url.slice((Math.max(0, url.lastIndexOf(".")) || Infinity) + 1),
        data: this.responseText,
        source: "URL"
      };
      if (callback != undefined)
        callback(file);
    }
    else {
      alert("Error: response status: " + this.status);
    }
  };

  // Open the URL, bypass the browser cache
  xhr.open("GET", url + ((/\?/).test(url) ? "&" : "?") + (new Date()).getTime());
  xhr.send();
}