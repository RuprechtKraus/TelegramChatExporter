using System.Text.Json;
using NUnit.Framework;
using TL;

namespace TelegramChatExporter.Tests;

[TestFixture]
public sealed class MediaTests
{
    private string directory = null!;

    [SetUp]
    public void SetUp() => directory = Directory.CreateTempSubdirectory("tce-tests-").FullName;

    [TearDown]
    public void TearDown() => Directory.Delete(directory, recursive: true);

    private static Message FileMessage(int id, string mime) => new()
    {
        id = id,
        media = new MessageMediaDocument { document = new Document { mime_type = mime } }
    };

    private static Task WriteBytes(Message message, Stream stream, CancellationToken token) =>
        stream.WriteAsync(new byte[] { 1, 2, 3 }, token).AsTask();

    [TestCase(false, false)]
    [TestCase(true, false)]
    [TestCase(false, true)]
    [TestCase(true, true)]
    public async Task RespectsIndependentOptionsAndTelegramAttributes(bool audio, bool video)
    {
        var requests = new List<int>();
        var exporter = new MediaExporter(directory, new(audio, video), (message, stream, token) =>
        {
            requests.Add(message.id);
            return WriteBytes(message, stream, token);
        });
        var voice = FileMessage(3, "application/octet-stream");
        ((Document)((MessageMediaDocument)voice.media).document).attributes = [new DocumentAttributeAudio()];
        var roundVideo = FileMessage(4, "application/octet-stream");
        ((Document)((MessageMediaDocument)roundVideo.media).document).attributes = [new DocumentAttributeVideo()];
        foreach (var message in new[] { FileMessage(1, "audio/mpeg"), FileMessage(2, "video/mp4"), voice, roundVideo })
        {
            var result = await exporter.SaveAsync(message);
            var isAudio = message.id is 1 or 3;
            var enabled = isAudio ? audio : video;
            Assert.That(result!.Type, Is.EqualTo(isAudio ? "audio" : "video"));
            Assert.That(result.Status, Is.EqualTo(enabled ? "downloaded" : "skipped"));
            Assert.That(requests.Contains(message.id), Is.EqualTo(enabled));
            Assert.That(result.Path != null, Is.EqualTo(enabled));
        }
    }

    [TestCase(MessageMediaDocument.Flags.voice, "audio")]
    [TestCase(MessageMediaDocument.Flags.round, "video")]
    [TestCase(MessageMediaDocument.Flags.video, "video")]
    public async Task TelegramFlagsAlsoRequireOptIn(MessageMediaDocument.Flags flag, string type)
    {
        var message = FileMessage(8, "application/octet-stream");
        ((MessageMediaDocument)message.media).flags = flag;
        var exporter = new MediaExporter(directory, new(), WriteBytes);
        var result = await exporter.SaveAsync(message);
        Assert.That(result!.Type, Is.EqualTo(type));
        Assert.That(result.Status, Is.EqualTo("skipped"));
        Assert.That(Directory.GetFileSystemEntries(directory), Is.Empty);
    }

    [Test]
    public async Task EphemeralPhotosAndVideosAreNotDownloaded()
    {
        var exporter = new MediaExporter(directory, new(true, true), WriteBytes);
        var message = FileMessage(16, "video/mp4");
        ((MessageMediaDocument)message.media).ttl_seconds = 20;
        Assert.That(await exporter.SaveAsync(message), Is.Null);
        message.media = new MessageMediaPhoto { photo = new Photo(), ttl_seconds = 10 };
        Assert.That(await exporter.SaveAsync(message), Is.Null);
        Assert.That(Directory.GetFileSystemEntries(directory), Is.Empty);
    }

    [Test]
    public async Task ImagesAreAutomaticAndCannotEscapeMediaDirectory()
    {
        var exporter = new MediaExporter(directory, new(), WriteBytes);
        var image = FileMessage(17, "IMAGE/PNG; charset=binary");
        ((Document)((MessageMediaDocument)image.media).document).attributes =
            [new DocumentAttributeFilename { file_name = "../../run.exe" }];
        Assert.That((await exporter.SaveAsync(image))!.Path, Is.EqualTo("media/image_17.png"));
        Assert.That(await exporter.SaveAsync(FileMessage(18, "application/pdf")), Is.Null);
        Assert.That(await exporter.SaveAsync(new Message()), Is.Null);
    }

    [Test]
    public async Task FailedFileDoesNotLoseMessageOrLeavePartialBytes()
    {
        var exporter = new MediaExporter(directory, new(), async (message, stream, token) =>
        {
            await WriteBytes(message, stream, token);
            throw new IOException("Download interrupted");
        });
        var result = await exporter.SaveAsync(FileMessage(1, "image/jpeg"));
        Assert.That(result!.Status, Is.EqualTo("failed"));
        Assert.That(result.Path, Is.Null);
        Assert.That(Directory.GetFiles(directory, "*", SearchOption.AllDirectories), Is.Empty);
    }

    private static async IAsyncEnumerable<ExportMessage> History(MediaExporter exporter, CancellationToken token)
    {
        var photo = new Message { id = 42, media = new MessageMediaPhoto { photo = new Photo() } };
        yield return new ExportMessage(42, 40, DateTimeOffset.UtcNow, "Оля", "Озеро", true,
            await exporter.SaveAsync(photo, token));
    }

    [Test]
    public async Task PublishesSelfContainedFolderWithCaptionReplyAndRelativePath()
    {
        var result = await JsonExporter.ExportChatAsync(directory, "Алтай", new(), WriteBytes,
            m => History(m, default));
        var folder = Path.GetDirectoryName(result.Path)!;
        Assert.That(Path.GetFileName(folder), Is.EqualTo(Path.GetFileNameWithoutExtension(result.Path)));
        using var json = JsonDocument.Parse(await File.ReadAllTextAsync(result.Path));
        var item = json.RootElement[0];
        Assert.That(item.GetProperty("text").GetString(), Is.EqualTo("Озеро"));
        Assert.That(item.GetProperty("replyToMessageId").GetInt32(), Is.EqualTo(40));
        Assert.That(item.GetProperty("isOutgoing").GetBoolean(), Is.True);
        var relative = item.GetProperty("media").GetProperty("path").GetString()!;
        Assert.That(relative, Is.EqualTo("media/image_42.jpg"));
        Assert.That(await File.ReadAllBytesAsync(Path.Combine(folder, relative)), Is.EqualTo(new byte[] { 1, 2, 3 }));
    }

    [Test]
    public async Task CancelDuringDownloadRemovesEntireStagingFolder()
    {
        using var cts = new CancellationTokenSource();
        await Assert.ThatAsync(() => JsonExporter.ExportChatAsync(directory, "Отмена", new(),
            async (message, stream, token) =>
            {
                await WriteBytes(message, stream, token);
                cts.Cancel();
            }, m => History(m, cts.Token), cts.Token), Throws.InstanceOf<OperationCanceledException>());
        Assert.That(Directory.GetFileSystemEntries(directory), Is.Empty);
    }
}
