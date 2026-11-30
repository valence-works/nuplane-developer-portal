using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Persistence.Migrations.SqlServer
{
    /// <inheritdoc />
    public partial class OrganizationAccess : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "AccessRevision",
                table: "Organizations",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "CanBuild",
                table: "Memberships",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "CanPublish",
                table: "Memberships",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<string>(
                name: "DisplayName",
                table: "Memberships",
                type: "nvarchar(160)",
                maxLength: 160,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Email",
                table: "Memberships",
                type: "nvarchar(254)",
                maxLength: 254,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "Id",
                table: "Memberships",
                type: "uniqueidentifier",
                nullable: false,
                defaultValueSql: "NEWID()");

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Memberships",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "IsFirstOwner",
                table: "Invitations",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.Sql("""
                UPDATE member SET [Email] = (
                    SELECT TOP (1) invite.[Email] FROM [Invitations] AS invite
                    WHERE invite.[OrganizationId] = member.[OrganizationId]
                      AND invite.[RedeemedByIssuer] COLLATE Latin1_General_100_BIN2 = member.[Issuer]
                      AND invite.[RedeemedBySubject] COLLATE Latin1_General_100_BIN2 = member.[Subject]
                      AND invite.[RedeemedUtc] IS NOT NULL
                    ORDER BY invite.[RedeemedUtc] DESC
                ) FROM [Memberships] AS member;
                UPDATE [Invitations] SET [IsFirstOwner] = 1 WHERE [Role] = 1;
                """);

            migrationBuilder.CreateIndex(
                name: "IX_Memberships_OrganizationId_Id",
                table: "Memberships",
                columns: new[] { "OrganizationId", "Id" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Memberships_OrganizationId_Id",
                table: "Memberships");

            migrationBuilder.DropColumn(
                name: "AccessRevision",
                table: "Organizations");

            migrationBuilder.DropColumn(
                name: "CanBuild",
                table: "Memberships");

            migrationBuilder.DropColumn(
                name: "CanPublish",
                table: "Memberships");

            migrationBuilder.DropColumn(
                name: "DisplayName",
                table: "Memberships");

            migrationBuilder.DropColumn(
                name: "Email",
                table: "Memberships");

            migrationBuilder.DropColumn(
                name: "Id",
                table: "Memberships");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Memberships");

            migrationBuilder.DropColumn(
                name: "IsFirstOwner",
                table: "Invitations");
        }
    }
}
