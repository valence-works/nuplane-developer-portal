using System.Net;
using System.Net.Sockets;

namespace Nuplane.Portal;

internal static class WorkspaceNetwork
{
    internal const string Client = "workspace-connections";

    public static SocketsHttpHandler CreateHandler(IHostEnvironment environment, IConfiguration config, bool developmentLoopback = true) => new()
    {
        AllowAutoRedirect = false, UseProxy = false, UseCookies = false, ConnectTimeout = TimeSpan.FromSeconds(8),
        ConnectCallback = async (context, ct) =>
        {
            var target = context.DnsEndPoint;
            var addresses = await Dns.GetHostAddressesAsync(target.Host, ct);
            var allowLoopback = developmentLoopback && environment.IsDevelopment() &&
                (config.GetValue<bool>("Feed:AllowLoopback") || config["Workspace:DevelopmentRegistry"] is not null);
            var loopback = allowLoopback && (target.Host is "localhost" or "127.0.0.1" or "::1");
            if (addresses.Length == 0 || addresses.Any(address => loopback ? !IPAddress.IsLoopback(address) : !PublicAddress(address)))
                throw new HttpRequestException("The connection must use a public endpoint.");

            SocketException? lastError = null;
            foreach (var address in addresses)
            {
                var socket = new Socket(address.AddressFamily, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
                try
                {
                    await socket.ConnectAsync(new IPEndPoint(address, target.Port), ct);
                    return new NetworkStream(socket, ownsSocket: true);
                }
                catch (SocketException error) { socket.Dispose(); lastError = error; }
                catch { socket.Dispose(); throw; }
            }
            throw new HttpRequestException("The connection could not be opened.", lastError);
        }
    };

    internal static bool DevelopmentRegistry(string value, IHostEnvironment environment, IConfiguration config) =>
        environment.IsDevelopment() && string.Equals(value, config["Workspace:DevelopmentRegistry"], StringComparison.OrdinalIgnoreCase) &&
        Uri.TryCreate($"http://{value}/", UriKind.Absolute, out var uri) && uri.IsLoopback && uri.Authority == value;

    private static bool PublicAddress(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        var bytes = address.GetAddressBytes();
        if (bytes.Length == 16)
            return (bytes[0] & 0xe0) == 0x20 && !(bytes[0] == 0x20 && bytes[1] == 0x02) &&
                !(bytes[0] == 0x20 && bytes[1] == 0x01 && (bytes[2] == 0 || bytes[2] == 0x0d && bytes[3] == 0xb8));

        var a = bytes[0];
        var b = bytes[1];
        var c = bytes[2];
        return a is not (0 or 10 or 127 or >= 224) && !(a == 100 && b is >= 64 and < 128) &&
            !(a == 169 && b == 254) && !(a == 172 && b is >= 16 and < 32) &&
            !(a == 192 && (b == 168 || b == 0 && c is 0 or 2)) && !(a == 198 && (b is 18 or 19 || b == 51 && c == 100)) &&
            !(a == 203 && b == 0 && c == 113) && !address.Equals(IPAddress.Parse("168.63.129.16"));
    }
}
