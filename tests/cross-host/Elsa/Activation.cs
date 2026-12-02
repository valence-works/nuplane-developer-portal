using Aster.Elsa;
using Aster.Elsa.Activities;
using Elsa.Common.Multitenancy;
using Elsa.Extensions;
using Elsa.Workflows;
using Elsa.Workflows.Activities;

internal static class Activation
{
    public static void Register(IServiceCollection services) => services.AddElsa(elsa => elsa.UseAster());

    public static async Task<string?> Apply(IServiceProvider services, string id, int version, HostSettings settings, CancellationToken ct)
    {
        using var tenant = services.GetRequiredService<ITenantAccessor>()
            .PushContext(new Tenant { Id = settings.Tenant, Name = settings.Tenant });
        var result = await services.GetRequiredService<IWorkflowRunner>().RunAsync(new Workflow {
            Root = new ActivateResourceVersion { ResourceId = new(id), ResourceVersion = new(version), Channel = new(settings.Channel) }
        }, cancellationToken: ct);
        if (result.WorkflowState.SubStatus != WorkflowSubStatus.Finished)
            throw new InvalidOperationException("The Aster activation workflow did not finish.");
        return result.WorkflowState.Id;
    }
}
