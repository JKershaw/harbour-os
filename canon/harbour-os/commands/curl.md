# curl

Agents and programs use it to speak to a server, most often to one that runs beside them, and what hands out work to an agent does it with `curl`. So it is a command like the others, which any program can start, and `which` finds it where it is. All of this is firm.

- It fetches one or more addresses and prints what comes, byte for byte. Without a scheme it is `http://`.
- `-X`, `-H`, `-A`, `-e`, `-u`, `-b`, `-d` with `--data-raw`, `--data-binary` and `--data-urlencode`, `--json`, `-G`, `-T` and `-F` say what is sent. `@FILE` and `@-` take it from a file or from the input, for headers too.
- `-o`, `-O`, `-i`, `-I`, `-D`, `-s`, `-S`, `-v`, `-N` and `-w` say what is shown, `-w` with `%{http_code}`, `%{content_type}`, `%{size_download}`, `%{time_total}`, `%{url_effective}`, `%{redirect_url}`, `%{num_redirects}`, `%{header_json}`, `\n` and `\t`.
- `-L`, `--max-redirs`, `-f`, `--fail-with-body`, `-m`, `--connect-timeout`, `--retry`, `--retry-delay`, `--compressed`, `-q` and `-V` do what they do in the original, and short options may stand together, as in `-fsSL`.
- `--unix-socket PATH` goes through that socket, and the address then only names the host and the path.
- Its exit codes and the words after `curl: (N)` are the original's, among them 3 for an address that makes no sense, 6 for a name that isn't known, 7 for nobody listening, 22 with `-f` for 400 and above, and 28 when the time is up. When the browser doesn't let it reach a site, it ends with 7 and says that this is why.
- What it doesn't know ends with 2 and `curl: option NAME: is unknown`. It never leaves one out without saying so.

`wget` is there for those who are used to it, and fetches a file in the same way: `-O`, `-q`, `-P`, `-c`, `-T`, `-t`, `--header` and `--post-data`. Without `-O` the file gets its name from the address.
