# The system's own dialog for choosing files and folders (spec 6.11; capability
# list `features/builder-input.md` BI-F10). It opens on the machine R runs on,
# which for a Builder used locally is the user's own: the Windows dialog from
# PowerShell, the same from WSL (the paths come back as Windows paths and are
# turned into Linux ones), the Finder's on macOS, `zenity` or `kdialog` on
# Linux. A dialog can stay open for minutes, so it runs in a process of its
# own and only its answer (a few lines of paths) comes back to the session.
# Where there is no dialog the page offers a typed path and the upload instead.

BAPP_PICK_CANCELLED <- "__CNX_PICK_CANCELLED__"

BAPP_PICK_PROMPTS <- c(
  dataset_files = "Choose data set files",
  dataset_folder = "Choose a SpatialData folder (.zarr)",
  output_folder = "Choose where to save the build",
  attach_tables = "Choose table files",
  attach_markers = "Choose marker gene tables",
  attach_immune = "Choose an immune repertoire file",
  attach_hla = "Choose an HLA typing file",
  project_save = "Choose a folder for the Project",
  project_open = "Choose the folder of the Project",
  relink_file = "Choose the data set file",
  relink_folder = "Choose the SpatialData folder (.zarr)",
  image_folder = "Choose an OME-Zarr or TIFF image folder",
  image_file = "Choose a picture (PNG, JPEG or TIFF)"
)

# The dialogs that choose files, and what each offers: the name of the kind
# of file and its extensions.
BAPP_PICK_FILES <- list(
  dataset_files = list(
    label = "Data sets",
    extensions = c("rds", "qs2", "h5ad", "h5mu", "zip")
  ),
  attach_tables = list(
    label = "Tables",
    extensions = BAPP_ATTACH_KINDS$tables$extensions
  ),
  attach_markers = list(
    label = "Marker gene tables",
    extensions = BAPP_ATTACH_KINDS$markers$extensions
  ),
  attach_immune = list(
    label = "Immune repertoires",
    extensions = BAPP_ATTACH_KINDS$immune$extensions
  ),
  attach_hla = list(
    label = "HLA typing",
    extensions = BAPP_ATTACH_KINDS$hla$extensions
  ),
  relink_file = list(
    label = "Data sets",
    extensions = c("rds", "qs2", "h5ad", "h5mu", "zip")
  ),
  image_file = list(
    label = "Pictures",
    extensions = c("png", "jpg", "jpeg", "tif", "tiff")
  )
)

# The dialogs that choose files; the others choose a folder.
bapp_pick_files <- function(kind) {
  kind %in%
    c(
      "dataset_files",
      "relink_file",
      "image_file",
      paste0("attach_", names(BAPP_ATTACH_KINDS))
    )
}

# The dialogs that take one file; the others of the files take several.
bapp_pick_single <- function(kind) {
  kind %in% c("relink_file", "image_file")
}

# What a file dialog shows: the name of the group of files and their
# extensions.
bapp_pick_filter <- function(kind) {
  BAPP_PICK_FILES[[kind]] %||% BAPP_PICK_FILES$dataset_files
}

bapp_is_wsl <- function() {
  identical(Sys.info()[["sysname"]], "Linux") &&
    (nzchar(Sys.getenv("WSL_DISTRO_NAME")) || nzchar(Sys.getenv("WSL_INTEROP")))
}

bapp_ps_quote <- function(x) {
  paste0("'", gsub("'", "''", x, fixed = TRUE), "'")
}

# The C# of the folder dialog of Windows (the file dialog in its folder mode;
# the old tree dialog is poor to use).
BAPP_FOLDER_DIALOG <- r"(
using System;
using System.Runtime.InteropServices;
[ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")]
internal class CnxFileOpenDialog {}
[Flags]
internal enum CnxOptions : uint { PickFolders = 0x20, ForceFileSystem = 0x40, NoChangeDirectory = 0x8, PathMustExist = 0x800 }
[ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface ICnxShellItem {
  void BindToHandler(IntPtr c, ref Guid h, ref Guid i, out IntPtr r);
  void GetParent(out ICnxShellItem p);
  void GetDisplayName(uint name, out IntPtr value);
  void GetAttributes(uint mask, out uint attributes);
  void Compare(ICnxShellItem other, uint hint, out int order);
}
[ComImport, Guid("D57C7288-D4AD-4768-BE02-9D969532D960"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface ICnxFileOpenDialog {
  [PreserveSig] int Show(IntPtr owner);
  void SetFileTypes(uint count, IntPtr filters);
  void SetFileTypeIndex(uint index);
  void GetFileTypeIndex(out uint index);
  void Advise(IntPtr events, out uint cookie);
  void Unadvise(uint cookie);
  void SetOptions(CnxOptions options);
  void GetOptions(out CnxOptions options);
  void SetDefaultFolder(ICnxShellItem item);
  void SetFolder(ICnxShellItem item);
  void GetFolder(out ICnxShellItem item);
  void GetCurrentSelection(out ICnxShellItem item);
  void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
  void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string name);
  void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
  void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
  void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
  void GetResult(out ICnxShellItem item);
  void AddPlace(ICnxShellItem item, int alignment);
  void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string extension);
  void Close(int result);
  void SetClientGuid(ref Guid guid);
  void ClearClientData();
  void SetFilter(IntPtr filter);
  void GetResults(out IntPtr items);
  void GetSelectedItems(out IntPtr items);
}
public static class CnxFolderPicker {
  public static string Pick(string title, IntPtr owner) {
    ICnxFileOpenDialog dialog = (ICnxFileOpenDialog)new CnxFileOpenDialog();
    ICnxShellItem item = null;
    IntPtr value = IntPtr.Zero;
    try {
      CnxOptions options;
      dialog.GetOptions(out options);
      dialog.SetOptions(options | CnxOptions.PickFolders | CnxOptions.ForceFileSystem | CnxOptions.NoChangeDirectory | CnxOptions.PathMustExist);
      dialog.SetTitle(title);
      int result = dialog.Show(owner);
      if (result == unchecked((int)0x800704C7)) return null;
      Marshal.ThrowExceptionForHR(result);
      dialog.GetResult(out item);
      item.GetDisplayName(0x80058000, out value);
      return Marshal.PtrToStringUni(value);
    } finally {
      if (value != IntPtr.Zero) Marshal.FreeCoTaskMem(value);
      if (item != null) Marshal.FinalReleaseComObject(item);
      Marshal.FinalReleaseComObject(dialog);
    }
  }
}
)"

# The PowerShell script of a dialog: one path a line, or the cancel marker.
bapp_pick_powershell <- function(kind) {
  prompt <- bapp_ps_quote(BAPP_PICK_PROMPTS[[kind]])
  cancel <- bapp_ps_quote(BAPP_PICK_CANCELLED)
  files <- BAPP_PICK_FILES[[kind]] %||% BAPP_PICK_FILES$dataset_files
  extensions <- paste0("*.", files$extensions, collapse = ";")
  dialog <- if (bapp_pick_files(kind)) {
    c(
      "$d = New-Object System.Windows.Forms.OpenFileDialog",
      paste0("$d.Title = ", prompt),
      paste0(
        "$d.Filter = ",
        bapp_ps_quote(sprintf(
          "%s (%s)|%s|All files (*.*)|*.*",
          files$label,
          extensions,
          extensions
        ))
      ),
      paste0(
        "$d.Multiselect = ",
        if (bapp_pick_single(kind)) "$false" else "$true"
      ),
      "$d.AutoUpgradeEnabled = $true",
      "if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {",
      "  $d.FileNames | ForEach-Object { [Console]::WriteLine($_) }",
      paste0("} else { [Console]::WriteLine(", cancel, ") }")
    )
  } else {
    c(
      paste0("$p = [CnxFolderPicker]::Pick(", prompt, ", $owner.Handle)"),
      paste0(
        "if ($null -ne $p) { [Console]::WriteLine($p) } else { [Console]::WriteLine(",
        cancel,
        ") }"
      )
    )
  }
  paste(
    c(
      "$ErrorActionPreference = 'Stop'",
      "Add-Type -AssemblyName System.Windows.Forms",
      "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
      if (!bapp_pick_files(kind)) {
        c(
          "$src = @'",
          BAPP_FOLDER_DIALOG,
          "'@",
          "Add-Type -TypeDefinition $src"
        )
      },
      "$owner = New-Object System.Windows.Forms.Form",
      "$owner.ShowInTaskbar = $false",
      "$owner.StartPosition = 'CenterScreen'",
      "$owner.Size = New-Object System.Drawing.Size(1, 1)",
      "$owner.Opacity = 0",
      "$owner.TopMost = $true",
      "$owner.Show()",
      "$owner.Activate()",
      "try {",
      paste0("  ", dialog),
      "} finally { $owner.Close(); $owner.Dispose() }"
    ),
    collapse = "\n"
  )
}

bapp_pick_encoded <- function(script) {
  raw <- iconv(script, from = "UTF-8", to = "UTF-16LE", toRaw = TRUE)[[1L]]
  gsub("\n", "", jsonlite::base64_enc(raw), fixed = TRUE)
}

#' How to run the dialog on this system
#'
#' @return `list(command, args, from_windows)`, or `NULL` when there is no
#'   dialog (a server without a screen).
#' @noRd
bapp_pick_spec <- function(
  kind,
  system = Sys.info()[["sysname"]],
  which = Sys.which,
  wsl = bapp_is_wsl()
) {
  prompt <- BAPP_PICK_PROMPTS[[kind]]
  files <- bapp_pick_files(kind)
  if (
    identical(system, "Windows") || (identical(system, "Linux") && isTRUE(wsl))
  ) {
    ps <- if (identical(system, "Windows")) {
      for (name in c("powershell.exe", "powershell", "pwsh.exe", "pwsh")) {
        hit <- unname(which(name))
        if (nzchar(hit)) break
      }
      hit
    } else {
      unname(which("powershell.exe"))
    }
    if (
      !nzchar(ps) || (identical(system, "Linux") && !nzchar(which("wslpath")))
    ) {
      return(NULL)
    }
    return(list(
      command = ps,
      args = c(
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-STA",
        "-EncodedCommand",
        bapp_pick_encoded(bapp_pick_powershell(kind))
      ),
      from_windows = identical(system, "Linux")
    ))
  }
  if (identical(system, "Darwin")) {
    what <- if (files) "choose file" else "choose folder"
    types <- if (identical(kind, "image_file")) {
      paste0(
        " of type {",
        paste0("\"", bapp_pick_filter(kind)$extensions, "\"", collapse = ", "),
        "}"
      )
    } else {
      ""
    }
    script <- sprintf(
      paste0(
        "try\n",
        "%s\n",
        "on error number -128\nreturn \"%s\"\nend try"
      ),
      if (files && bapp_pick_single(kind)) {
        paste0(
          "return POSIX path of (choose file with prompt \"",
          prompt,
          "\"",
          types,
          ")"
        )
      } else if (files) {
        paste0(
          "set f to choose file with prompt \"",
          prompt,
          "\" with multiple selections allowed\n",
          "set out to \"\"\nrepeat with x in f\nset out to out & POSIX path of x & linefeed\n",
          "end repeat\nreturn out"
        )
      } else {
        paste0("return POSIX path of (", what, " with prompt \"", prompt, "\")")
      },
      BAPP_PICK_CANCELLED
    )
    return(list(
      command = "osascript",
      args = c("-e", script),
      from_windows = FALSE
    ))
  }
  zenity <- unname(which("zenity"))
  if (nzchar(zenity)) {
    return(list(
      command = zenity,
      args = c(
        "--file-selection",
        paste0("--title=", prompt),
        if (files && !bapp_pick_single(kind)) {
          c("--multiple", "--separator=\n")
        } else if (!files) {
          "--directory"
        },
        if (identical(kind, "image_file")) bapp_pick_zenity_filters(kind)
      ),
      from_windows = FALSE
    ))
  }
  kdialog <- unname(which("kdialog"))
  if (nzchar(kdialog)) {
    return(list(
      command = kdialog,
      args = c(
        if (files) "--getopenfilename" else "--getexistingdirectory",
        path.expand("~"),
        if (files) {
          sprintf(
            "%s (%s)",
            bapp_pick_filter(kind)$label,
            paste0("*.", bapp_pick_filter(kind)$extensions, collapse = " ")
          )
        },
        "--title",
        prompt,
        if (files && !bapp_pick_single(kind)) {
          c("--multiple", "--separate-output")
        }
      ),
      from_windows = FALSE
    ))
  }
  NULL
}

# The filters of `zenity` (it matches the case of the extension).
bapp_pick_zenity_filters <- function(kind) {
  filter <- bapp_pick_filter(kind)
  patterns <- c(filter$extensions, toupper(filter$extensions))
  c(
    sprintf(
      "--file-filter=%s | %s",
      filter$label,
      paste0("*.", patterns, collapse = " ")
    ),
    "--file-filter=All files | *"
  )
}

# Windows paths to the ones of this system, in one call of `wslpath`.
bapp_pick_wslpaths <- function(paths) {
  out <- processx::run(
    "sh",
    c(
      "-c",
      "for p in \"$@\"; do wslpath -u \"$p\" || exit 1; done",
      "sh",
      paths
    ),
    error_on_status = FALSE
  )
  lines <- trimws(strsplit(out$stdout %||% "", "\n", fixed = TRUE)[[1L]])
  if (!identical(out$status, 0L) || length(lines) != length(paths)) {
    stop(
      "a path the dialog returned cannot be reached from here",
      call. = FALSE
    )
  }
  lines
}

#' Open a dialog
#'
#' The option `cerebro.builder.picker` replaces the dialog (tests, and a
#' machine with its own): a function of the kind that gives `list(command,
#' args)` to run, or `list(paths = ...)` for an answer at once.
#' @return A pick: `list(kind, process, spec)`, `list(kind, paths)` for an
#'   answer at once, or `list(kind, error)`.
#' @noRd
bapp_pick_start <- function(kind) {
  spec <- getOption("cerebro.builder.picker", bapp_pick_spec)(kind)
  if (is.null(spec)) {
    return(list(
      kind = kind,
      error = paste0(
        "There is no system dialog to choose with on this machine. ",
        "Type the path, or upload the file."
      )
    ))
  }
  if (!is.null(spec$paths)) {
    return(list(kind = kind, paths = as.character(spec$paths)))
  }
  process <- tryCatch(
    processx::process$new(
      spec$command,
      spec$args,
      stdout = "|",
      stderr = "|",
      cleanup = TRUE,
      cleanup_tree = TRUE,
      windows_hide_window = TRUE,
      encoding = "UTF-8"
    ),
    error = function(e) e
  )
  if (inherits(process, "error")) {
    return(list(kind = kind, error = conditionMessage(process)))
  }
  list(kind = kind, process = process, spec = spec)
}

bapp_pick_alive <- function(pick) {
  !is.null(pick$process) && isTRUE(pick$process$is_alive())
}

bapp_pick_kill <- function(pick) {
  if (bapp_pick_alive(pick)) {
    tryCatch(pick$process$kill(), error = function(e) NULL)
  }
  invisible(NULL)
}

#' What a finished dialog chose
#'
#' @return `list(paths)` (empty when the user cancelled) or `list(error)`.
#' @noRd
bapp_pick_collect <- function(pick) {
  if (!is.null(pick$error)) {
    return(list(error = pick$error))
  }
  if (!is.null(pick$paths)) {
    return(list(paths = pick$paths))
  }
  lines <- function(x) {
    x <- trimws(gsub("\r", "", x, fixed = TRUE), which = "right")
    x[nzchar(x)]
  }
  out <- lines(pick$process$read_all_output_lines())
  err <- lines(pick$process$read_all_error_lines())
  status <- pick$process$get_exit_status()
  if (identical(out, BAPP_PICK_CANCELLED) && !length(err)) {
    return(list(paths = character()))
  }
  if (!identical(status, 0L) || !length(out)) {
    # zenity and kdialog end with status 1 when the user cancels
    if (!length(out) && !length(err)) {
      return(list(paths = character()))
    }
    return(list(
      error = paste(
        c("The system dialog did not work:", utils::head(err, 3L)),
        collapse = " "
      )
    ))
  }
  if (BAPP_PICK_CANCELLED %in% out) {
    return(list(paths = character()))
  }
  if (isTRUE(pick$spec$from_windows)) {
    out <- tryCatch(bapp_pick_wslpaths(out), error = function(e) e)
    if (inherits(out, "error")) {
      return(list(error = conditionMessage(out)))
    }
  }
  list(paths = out)
}
