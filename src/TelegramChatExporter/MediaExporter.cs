using System.Text.Json.Serialization;
using TL;

namespace TelegramChatExporter;

public sealed record MediaOptions(bool Audio = false, bool Video = false);

public sealed record ExportMedia(
    [property: JsonPropertyName("type")] string Type,
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("path")] string? Path,
    [property: JsonPropertyName("mimeType")] string MimeType);

public sealed class MediaExporter(string directory, MediaOptions options, MediaExporter.Download download)
{
    public delegate Task Download(Message message, Stream output, CancellationToken token);

    public static Download TelegramDownload(WTelegram.Client client) => async (message, output, token) =>
    {
        void Progress(long transferred, long total) => token.ThrowIfCancellationRequested();
        switch (message.media)
        {
            case MessageMediaPhoto { photo: Photo photo }:
                await client.DownloadFileAsync(photo, output, progress: Progress);
                break;
            case MessageMediaDocument { document: Document document }:
                await client.DownloadFileAsync(document, output, progress: Progress);
                break;
            default:
                throw new InvalidOperationException("Неизвестный тип вложения.");
        }
    };

    private static (string Type, string Mime, string Extension)? Describe(Message message)
    {
        if (message.media is MessageMediaPhoto { photo: Photo, ttl_seconds: 0 })
            return ("image", "image/jpeg", "jpg");
        if (message.media is not MessageMediaDocument { document: Document document, ttl_seconds: 0 } media)
            return null;
        var attributes = document.attributes ?? [];
        if (attributes.Any(a => a is DocumentAttributeSticker)) return null;

        var mime = (document.mime_type ?? "").Split(';')[0].Trim().ToLowerInvariant();
        // Telegram attributes identify video notes and voice messages even with a generic MIME type.
        const MessageMediaDocument.Flags videoFlags = MessageMediaDocument.Flags.video | MessageMediaDocument.Flags.round;
        if ((media.flags & videoFlags) != 0 || attributes.Any(a => a is DocumentAttributeVideo))
        {
            if (!mime.StartsWith("video/", StringComparison.Ordinal)) mime = "video/mp4";
        }
        else if (media.flags.HasFlag(MessageMediaDocument.Flags.voice) || attributes.Any(a => a is DocumentAttributeAudio))
        {
            if (!mime.StartsWith("audio/", StringComparison.Ordinal)) mime = "audio/ogg";
        }

        // Never use a sender-provided filename as a path or an executable extension.
        var type = mime.Split('/')[0];
        if (type is not ("image" or "audio" or "video") || !mime.Contains('/')) return null;
        var extension = mime switch
        {
            "image/jpeg" or "image/jpg" => "jpg",
            "image/png" => "png",
            "image/gif" => "gif",
            "image/webp" => "webp",
            "image/heic" => "heic",
            "image/heif" => "heif",
            "image/avif" => "avif",
            "image/bmp" => "bmp",
            "image/tiff" => "tiff",
            "audio/mpeg" or "audio/mp3" => "mp3",
            "audio/mp4" or "audio/x-m4a" => "m4a",
            "audio/ogg" => "ogg",
            "audio/opus" => "opus",
            "audio/webm" or "video/webm" => "webm",
            "audio/aac" => "aac",
            "audio/wav" or "audio/x-wav" => "wav",
            "audio/flac" or "audio/x-flac" => "flac",
            "video/mp4" or "video/x-m4v" => "mp4",
            "video/quicktime" => "mov",
            "video/x-msvideo" => "avi",
            "video/x-matroska" => "mkv",
            "video/ogg" => "ogv",
            "video/mpeg" => "mpeg",
            "video/3gpp" => "3gp",
            _ => "bin"
        };
        return (type, mime, extension);
    }

    public async Task<ExportMedia?> SaveAsync(Message message, CancellationToken token = default)
    {
        token.ThrowIfCancellationRequested();
        if (Describe(message) is not { } info) return null;
        var (type, mime, extension) = info;
        if ((type == "audio" && !options.Audio) || (type == "video" && !options.Video))
            return new(type, "skipped", null, mime);

        var name = $"{type}_{message.id}.{extension}";
        var media = Directory.CreateDirectory(Path.Combine(directory, "media"));
        var path = Path.Combine(media.FullName, name);
        try
        {
            // Wait for the transfer to stop before disposing the stream or retrying it.
            await TelegramHistory.WithFloodWaitAsync(async () =>
            {
                await using var output = new FileStream(path, FileMode.Create, FileAccess.Write,
                    FileShare.None, 65536, useAsync: true);
                await download(message, output, token);
                token.ThrowIfCancellationRequested();
                if (output.Length == 0) throw new InvalidDataException("Пустой файл.");
                return output.Length;
            }, token);
            return new(type, "downloaded", $"media/{name}", mime);
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            File.Delete(path);
            token.ThrowIfCancellationRequested();
            Console.Error.WriteLine($"Вложение сообщения {message.id} пропущено ({ex.GetType().Name}).");
            return new(type, "failed", null, mime);
        }
    }
}
